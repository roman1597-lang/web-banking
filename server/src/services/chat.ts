// The chat service (D140): one question in, one saved answer out. It knows
// its asker only as an owner key and some caps, so no account data can reach
// the model (D135); the routes work those out.

import { createHash } from 'node:crypto';
import type { Deps } from '../app';
import { ApiError } from '../errors';
import {
  CHAT_ACCOUNT_WINDOW_MS,
  CHAT_DAY_MS,
  CHAT_IP_WINDOW_MS,
  CHAT_LIFETIME_MS,
  CHAT_TURNS_SENT,
  CHATS_PER_ACCOUNT,
  CHATS_PER_VISITOR_IP,
  CHATS_SHARED,
  CHATS_SITE,
  VISITOR_CHAT_LIFETIME_MS,
} from '../limits';
import { LlmCutOffError, type LlmReply, LlmUnavailableError } from '../llm';
import type { Store } from '../store/store';
import { AttemptLimiter, type Taken } from './limiter';

/** The chat caps (D141). Like the login limits, they live in MongoDB
 * (D101), so a restart keeps the counts. */
export function createChatLimits(store: Store) {
  return {
    account: new AttemptLimiter(
      store,
      'chat:account:',
      CHATS_PER_ACCOUNT,
      CHAT_ACCOUNT_WINDOW_MS,
    ),
    ip: new AttemptLimiter(
      store,
      'chat:ip:',
      CHATS_PER_VISITOR_IP,
      CHAT_IP_WINDOW_MS,
    ),
    shared: new AttemptLimiter(
      store,
      'chat:shared:',
      CHATS_SHARED,
      CHAT_DAY_MS,
    ),
    site: new AttemptLimiter(store, 'chat:site:', CHATS_SITE, CHAT_DAY_MS),
  };
}
// `ReturnType<typeof f>` = the type of what f returns.
export type ChatLimits = ReturnType<typeof createChatLimits>;

/** One cap a message counts in: its limiter, its key, and what a user whose
 * message it refuses is told. */
export interface Cap {
  limit: AttemptLimiter;
  key: string;
  refusal: string;
}

/** Who asks, in the only terms the service needs. */
export interface Asker {
  owner: string; // whose chat it is: `account:<email>`, for example
  caps: Cap[]; // checked in this order
  now: Date; // read once, before the model call: the service never rereads it
  expiresAt: Date; // the chat's end after this message
}

/** A logged-in asker: 401 if the account is gone or has ended. Reads the
 * account only for its verified and demo flags and its end. */
export async function accountAsker(
  deps: Deps,
  limits: ChatLimits,
  email: string,
): Promise<Asker> {
  const account = await deps.store.getAccount(email);
  const now = deps.clock.now();
  // A valid token can outlive its account: an ended demo's may even still
  // be on disk, since MongoDB's cleanup runs late.
  const ended = account?.expiresAt && account.expiresAt <= now;
  if (!account?.verified || ended) {
    throw new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.');
  }
  const own: Cap = {
    limit: limits.account,
    key: email,
    refusal: 'You have sent too many messages. Try again later.',
  };
  return {
    owner: `account:${email}`,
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

// `all` = one count for everyone, so the key never changes.
const sharedCap = (limits: ChatLimits): Cap => ({
  limit: limits.shared,
  key: 'all',
  refusal:
    'The chat has reached its daily limit for demo accounts and visitors. ' +
    'Try again later.',
});
const siteCap = (limits: ChatLimits): Cap => ({
  limit: limits.site,
  key: 'all',
  refusal: 'The chat has reached its daily limit. Try again later.',
});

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

const unavailable = () =>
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
  // Only `role` and `content`: ids, times and traces stay here. An even
  // number of turns, so the first one sent is a question.
  const saved = (chat?.turns ?? [])
    .slice(-CHAT_TURNS_SENT)
    .map(({ role, content }) => ({ role, content }));
  let reply: LlmReply;
  try {
    reply = await llm.answer({
      system: rules,
      // The question goes as typed; only the saved copy is masked.
      turns: [...saved, { role: 'user', content: message }],
    });
  } catch (err) {
    // The port's two errors, whose messages are safe to log. Any other is
    // a bug: the error handler logs it and answers 500.
    if (err instanceof LlmCutOffError || err instanceof LlmUnavailableError) {
      console.error(`Chat failed: ${err.name}: ${err.message}`);
      throw unavailable();
    }
    throw err;
  }
  const { kind, answer } = reply;
  const turn = await deps.store.addToChat(
    asker.owner,
    { question: message, answer, kind },
    asker.now,
    asker.expiresAt,
  );
  return { id: turn.id, kind, answer };
}
