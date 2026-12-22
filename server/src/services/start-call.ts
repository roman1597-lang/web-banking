// POST /calls (spec `startCall`; D207-D211): a logged-in customer starts a
// call with support, or gets back into the one still open.

import type { Deps } from '../app';
import { ApiError } from '../errors';
import { MailNotSentError } from '../mailer';
import type { CallTopic } from '../store/store';
import { checkMails, countCall, giveMailBack, takeMail } from './call-caps';
import { signCallToken } from './call-token';
import { dropCall, markMailed, needsNewCall, openCall, stillOpen } from './calls';
import { hasEnded } from './demo';
import type { Taken } from './limiter';

/** Video calls are off: a setting is missing (D203, D210). */
export const callsOff = () =>
  new ApiError(
    503,
    'CALLS_UNAVAILABLE',
    'Video calls are unavailable right now. The rest of the bank still works.',
  );

const unreachable = () =>
  new ApiError(
    503,
    'SUPPORT_UNREACHABLE',
    "Support can't be reached right now. Try again later.",
  );

/** The spec's `Call` for the customer `email`, from their login. */
export async function startCall(deps: Deps, email: string, topic: CallTopic) {
  const { calls, store, clock, mailer, config } = deps;
  if (!calls) throw callsOff();
  const account = await store.getAccount(email);
  if (!account || hasEnded(account, clock.now())) {
    throw new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.');
  }
  const asked = clock.now();
  if (await needsNewCall(store, email, asked)) await checkMails(store, asked);
  // Before the mail: a customer over the caps must not reach support.
  await countCall(store, { email, demo: account.demo === true }, clock.now());

  // Twice at most: support may hang up while a customer returns, and then
  // the second round starts a new call.
  for (let round = 0; round < 2; round += 1) {
    const now = clock.now();
    const opened = await openCall(store, config.appOrigin, { email, topic }, now);
    if (opened === 'unsent') break;
    const { link } = opened;
    const { callId, room } = opened.call;
    let token: string;
    let mail: Taken | undefined;
    try {
      token = await signCallToken(calls, room, 'customer', now);
      if (link !== undefined) mail = await takeMail(store, now);
    } catch (error) {
      if (link !== undefined) await dropCall(store, callId);
      throw error; // a 500, our own fault, or the 429 of D212
    }
    if (link !== undefined) {
      const sent = await mailSupport(() =>
        mailer.sendCallInvite(calls.mailTo, topic, link),
      );
      if (sent === 'sent') {
        // An error here is a 500: the link in the mail still works.
        await markMailed(store, callId);
      } else {
        // First: an error in the clean-up below must not keep the count. A
        // mail that timed out may have gone out, so that one stays counted.
        if (sent === 'not sent' && mail) await giveMailBack(store, mail);
        // The call stays if support joined all the same.
        await dropCall(store, callId);
        if (!(await stillOpen(store, callId, clock.now()))) break;
      }
    }
    // Read again, so that the answer is true now: a mail can take seconds.
    const call = await stillOpen(store, callId, clock.now());
    if (call) {
      const { answerWithinSeconds } = call;
      return { callId, appId: calls.appId, room, token, answerWithinSeconds };
    }
  }
  throw unreachable();
}

/** 'unknown' = no answer, so it may still arrive. The log gets the error's
 * name only: its message may hold support's address. */
async function mailSupport(
  send: () => Promise<void>,
): Promise<'sent' | 'not sent' | 'unknown'> {
  try {
    await send();
    return 'sent';
  } catch (error) {
    const name = error instanceof Error ? error.name : 'unknown error';
    console.error(`Support was not mailed: ${name}`);
    return error instanceof MailNotSentError ? 'not sent' : 'unknown';
  }
}
