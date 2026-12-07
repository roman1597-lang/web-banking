// The chat service (D140): one question in, one saved answer out. It knows
// its asker only as an owner key and some caps, so no account data can reach
// the model (D135); the routes work those out.

import { createHash, randomUUID } from 'node:crypto';
import type { Deps } from '../app';
import { ApiError } from '../errors';
import {
  CHAT_LIFETIME_MS,
  CHAT_TURNS_SENT,
  VISITOR_CHAT_LIFETIME_MS,
} from '../limits';
import { LlmCutOffError, type LlmReply, LlmUnavailableError } from '../llm';
import { type Cap, type ChatLimits, sharedCap, siteCap } from './chat-caps';
import { hasEnded } from './demo';
import type { AttemptLimiter, Taken } from './limiter';
import type { CardOutcome } from '../store/store';

/** Who asks, in the only terms the service needs. */
export interface Asker {
  owner: string; // whose chat it is: `account:<email>`, for example
  caps: Cap[]; // checked in this order
  now: Date; // read once, before the model call: the service never rereads it
  expiresAt: Date; // the chat's end after this message
  /** A demo account: the assistant keeps its thread 24 hours (D165). */
  demo?: true;
}

/** A logged-in asker: 401 if the account is gone or has ended. Reads the
 * account only for its verified and demo flags and its end. */
export async function accountAsker(
  deps: Pick<Deps, 'store' | 'clock'>,
  limits: ChatLimits,
  email: string,
): Promise<Asker> {
  const account = await deps.store.getAccount(email);
  const now = deps.clock.now();
  // A valid token can outlive its account: an ended demo's may even still
  // be on disk, since MongoDB's cleanup runs late.
  if (!account?.verified || hasEnded(account, now)) {
    throw new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.');
  }
  const own: Cap = {
    limit: limits.account,
    key: email,
    refusal: 'You have sent too many messages. Try again later.',
  };
  return {
    owner: `account:${email}`,
    ...(account.demo ? { demo: true as const } : {}),
    now,
    caps: [own, ...(account.demo ? [sharedCap(limits)] : []), siteCap(limits)],
    // A demo's chat ends with its account (D142). The demo receiver never
    // expires, so it gets the 7 days, as a real account does.
    expiresAt:
      account.expiresAt ??
      new Date(now.getTime() + CHAT_LIFETIME_MS),
  };
}

/** A logged-out asker. The chat is the cookie's, stored by its SHA-256
 * only; the cap is the IP address's, so a new cookie never resets it. */
export function visitorAsker(
  deps: Deps,
  limits: ChatLimits,
  cookie: string,
  ip: string,
): Asker {
  const now = deps.clock.now();
  const hash = createHash('sha256').update(cookie).digest('hex');
  const own: Cap = {
    limit: limits.ip,
    key: ip,
    refusal: 'Too many messages from this network. Try again later.',
  };
  return {
    owner: `visitor:${hash}`,
    now,
    caps: [own, sharedCap(limits), siteCap(limits)],
    expiresAt: new Date(now.getTime() + VISITOR_CHAT_LIFETIME_MS),
  };
}

/** The asker's saved turns in the API's shape. It needs no model, so it
 * works while chat is off (D143). */
export async function readChat(deps: Deps, { owner, now }: Asker) {
  const chat = await deps.store.getChat(owner, now);
  return {
    // Field by field, so a new stored field, such as today's trace id
    // (D145) or refused mark (D147), never reaches the browser by itself.
    turns: (chat?.turns ?? []).map((turn) => ({
      id: turn.id,
      role: turn.role,
      content: turn.content,
      ...(turn.kind ? { kind: turn.kind } : {}), // answers only
      // Answers that settled a card only (D173): the outcome, field by field.
      ...(turn.transfer ? { transfer: outcome(turn.transfer) } : {}),
      // Answers only: a vote needs a trace and a login (D145).
      ...(turn.role === 'assistant'
        ? { votable: Boolean(turn.traceId) && owner.startsWith('account:') }
        : {}),
      // Voted answers only (D145): the vote, never its time.
      ...(turn.vote ? { vote: turn.vote.value } : {}),
      createdAt: turn.at.toISOString(),
    })),
  };
}

/** A card's outcome in the API's shape: `code` only with `refused`. */
export function outcome({ status, code }: CardOutcome): CardOutcome {
  return { status, ...(status === 'refused' && code ? { code } : {}) };
}

/** Counts one message in every cap, in order. A refusal or a database error
 * gives the earlier counts back, since nothing reached the model. (The count
 * `take` itself was adding when the database failed may stay.) */
export async function countMessage(caps: Cap[], nowMs: number): Promise<void> {
  const counted: { limit: AttemptLimiter; taken: Taken }[] = [];
  try {
    for (const { limit, key, refusal } of caps) {
      const taken = await limit.take(key, nowMs);
      if (taken.wait > 0) {
        throw new ApiError(429, 'TOO_MANY_MESSAGES', refusal, undefined, {
          'Retry-After': String(taken.wait),
        });
      }
      counted.push({ limit, taken });
    }
  } catch (err) {
    // `allSettled` waits for every one, so a failed give-back stops neither
    // the others nor the answer. Its message could name a user's key, so
    // the log says only that it failed.
    const results = await Promise.allSettled(
      counted.map((c) => c.limit.giveBack(c.taken)),
    );
    if (results.some((r) => r.status === 'rejected')) {
      console.error('Chat: a count could not be given back');
    }
    throw err;
  }
}

export const unavailable = () =>
  new ApiError(
    503,
    'CHAT_UNAVAILABLE',
    'Chat is unavailable right now. The rest of the bank still works.',
  );

/** Answers `message` and saves both. 503 when chat is off (nothing counted)
 * or the model fails (counted, nothing saved). 429 past a cap. */
export async function answerChat(deps: Deps, asker: Asker, message: string) {
  if (!deps.chat) throw unavailable();
  const { llm, rules } = deps.chat;
  // Read before counting: if the database fails here, nothing is counted.
  const chat = await deps.store.getChat(asker.owner, asker.now);
  await countMessage(asker.caps, asker.now.getTime());
  // Only `role` and `content`: ids, times and traces stay here. The
  // refused turns are dropped before the slice (D147), so they take none of
  // its places. An even number of turns, so the first one sent is a question.
  const saved = (chat?.turns ?? [])
    .filter((turn) => !turn.refused)
    .slice(-CHAT_TURNS_SENT)
    .map(({ role, content }) => ({ role, content }));
  // Made before the call, so a new chat's first trace has it too (D153).
  const newThreadId = chat ? undefined : randomUUID();
  let reply: LlmReply;
  try {
    reply = await llm.answer(
      {
        system: rules,
        // The question goes as typed; only the saved copy is masked.
        turns: [...saved, { role: 'user', content: message }],
      },
      chat?.threadId ?? newThreadId,
    );
  } catch (err) {
    // The port's two errors, whose messages are safe to log. Any other is
    // a bug: the error handler logs it and answers 500.
    if (err instanceof LlmCutOffError || err instanceof LlmUnavailableError) {
      console.error(`Chat failed: ${err.name}: ${err.message}`);
      throw unavailable();
    }
    throw err;
  }
  const { kind, answer, traceId, refused } = reply;
  const turn = await deps.store.addToChat(
    asker.owner,
    // Only a new chat's id: if cleanup has just removed the old chat, the
    // store makes a new one, so two chats never share an id.
    { question: message, answer, kind, traceId, refused, threadId: newThreadId },
    asker.now,
    asker.expiresAt,
  );
  // A vote needs a trace and a login (D145). Visitors' owners are
  // `visitor:...` (accountAsker makes the `account:` ones).
  const votable = Boolean(traceId) && asker.owner.startsWith('account:');
  return { id: turn.id, kind, answer, votable };
}
