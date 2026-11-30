// The chat service (D140): one question in, one saved answer out. It knows
// its asker only as an owner key, so no account data can reach the model
// (D135); the routes work the owner out.

import type { Deps } from '../app';
import { ApiError } from '../errors';
import { CHAT_LIFETIME_MS, CHAT_TURNS_SENT } from '../limits';
import { LlmCutOffError, type LlmReply, LlmUnavailableError } from '../llm';

/** Who asks, in the only terms the service needs. */
export interface Asker {
  owner: string; // whose chat it is: `account:<email>`, for example
  expiresAt: Date; // the chat's end after this message
}

/** A logged-in asker: 401 if the account is gone or has ended. Reads the account for its
 * end only. */
export async function accountAsker(
  deps: Deps,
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
  return {
    owner: `account:${email}`,
    // A demo's chat ends with its account (D142). The demo receiver never
    // expires, so it gets the 7 days, as a real account does.
    expiresAt:
      account.expiresAt ??
      new Date(now.getTime() + CHAT_LIFETIME_MS),
  };
}

const unavailable = () =>
  new ApiError(
    503,
    'CHAT_UNAVAILABLE',
    'Chat is unavailable right now. Your account still works.',
  );

/** Answers `message` and saves both. 503 when chat is off or the
 * model fails (nothing saved). The caps (D141) come in the next PR. */
export async function answerChat(deps: Deps, asker: Asker, message: string) {
  if (!deps.chat) throw unavailable();
  const { llm, rules } = deps.chat;
  const now = deps.clock.now();
  const chat = await deps.store.getChat(asker.owner, now);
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
    now,
    asker.expiresAt,
  );
  return { id: turn.id, kind, answer };
}
