// POST /calls (spec `startCall`; D207-D211): a logged-in customer starts a
// call with support, or gets back into the one still open.

import type { Deps } from '../app';
import { ApiError } from '../errors';
import type { CallTopic } from '../store/store';
import { countCall } from './call-caps';
import { signCallToken } from './call-token';
import { dropCall, markMailed, openCall, stillOpen } from './calls';
import { hasEnded } from './demo';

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
  // Before the mail: a customer over the caps must not reach support.
  await countCall(store, { email, demo: account.demo === true }, clock.now());

  // Twice at most: support may hang up while a customer returns, and then
  // the second round starts a new call.
  for (let round = 0; round < 2; round += 1) {
    const now = clock.now();
    const opened = await openCall(store, config.appOrigin, { email, topic }, now);
    if (opened === 'unsent') break;
    const { call, link } = opened;
    const { callId, room, answerWithinSeconds } = call;
    let token: string;
    try {
      token = await signCallToken(calls, room, 'customer', now);
    } catch (error) {
      if (link !== undefined) await dropCall(store, callId);
      throw error; // our own fault: a 500
    }
    if (link !== undefined) {
      try {
        await mailer.sendCallInvite(calls.mailTo, topic, link);
        await markMailed(store, callId);
      } catch (error) {
        // The error's name only: its message may hold support's address.
        const name = error instanceof Error ? error.name : 'unknown error';
        console.error(`Support was not mailed: ${name}`);
        // It stays if support joined all the same; asked below.
        await dropCall(store, callId);
        if (!(await stillOpen(store, callId, clock.now()))) break;
      }
    }
    if (await stillOpen(store, callId, clock.now())) {
      return { callId, appId: calls.appId, room, token, answerWithinSeconds };
    }
  }
  throw unreachable();
}
