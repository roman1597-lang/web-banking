// Votes on chat answers (D145, D160): a thumbs up or down on one of the
// caller's own saved answers, saved on the answer, then sent as a score.

import type { Deps } from '../app';
import { ApiError } from '../errors';
import type { Vote } from '../store/store';
import { AttemptLimiter } from './limiter';

// Votes per account inside a sliding hour (D146, D10). Here, not in
// limits.ts: every value there is in the bot's prompt, which can't change
// after the last held-out score (D138), and the bot needn't know this one.
export const VOTES_PER_ACCOUNT = 30;
export const VOTE_WINDOW_MS = 60 * 60 * 1000;

/** The vote cap, kept in MongoDB like the chat caps (D101). */
export function createVoteLimit(store: Deps['store']): AttemptLimiter {
  return new AttemptLimiter(
    store,
    'vote:account:',
    VOTES_PER_ACCOUNT,
    VOTE_WINDOW_MS,
  );
}

/** Saves `value` on the answer `answerId` in `owner`'s chat and sends its
 * score. Counted first, so a 404 counts too and ids can't be tried for
 * free; a 429 counts nothing. 404 when the caller's chat has no such
 * answer with a trace. */
export async function voteOnAnswer(
  deps: Deps,
  limit: AttemptLimiter,
  voter: { email: string; owner: string; now: Date },
  answerId: string,
  value: Vote['value'],
): Promise<void> {
  const taken = await limit.take(voter.email, voter.now.getTime());
  if (taken.wait > 0) {
    throw new ApiError(
      429,
      'TOO_MANY_VOTES',
      'You have voted too many times. Try again later.',
      undefined,
      { 'Retry-After': String(taken.wait) },
    );
  }
  const saved = await deps.store.setVote(
    voter.owner,
    answerId,
    value,
    voter.now,
  );
  if (!saved) {
    throw new ApiError(
      404,
      'ANSWER_NOT_FOUND',
      'This answer is not in your chat, or it takes no vote.',
    );
  }
  // After the save: a lost score never loses the vote (D160).
  deps.scores?.vote(saved.traceId, answerId, value, saved.firstAt);
}
