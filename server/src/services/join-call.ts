// POST /calls/invited and /calls/invited/end (spec; D205, D208-D210):
// support joins a customer's call from the mailed link, and hangs up. No
// login: the link's code is the permission, and after the first join the
// browser's cookie too.

import type { Deps } from '../app';
import { ApiError } from '../errors';
import { signCallToken } from './call-token';
import { claimLink, closeCall, findJoined, findLink } from './calls';
import { hasEnded } from './demo';
import { callsOff } from './start-call';

// One answer for every link that opens nothing, so that it tells a
// stranger nothing about why.
const notFound = () =>
  new ApiError(
    404,
    'INVITE_NOT_FOUND',
    'This link was already used or has ended.',
  );

/** True when the customer can't be in a call: their account is gone, or
 * their demo has ended (D125). */
async function customerGone(deps: Deps, email: string): Promise<boolean> {
  const account = await deps.store.getAccount(email);
  return !account || hasEnded(account, deps.clock.now());
}

/** The spec's `Call` for support. `cookie` = the browser's cookie to set,
 * on a link's first join only. */
export async function joinCall(
  deps: Deps,
  code: string,
  browser: string | undefined,
) {
  const { calls, store, clock } = deps;
  if (!calls) throw callsOff();
  const now = clock.now();
  const found = await findLink(store, code, browser, now);
  if (!found || (await customerGone(deps, found.email))) throw notFound();
  const { callId, room, first } = found;
  // Before the claim: a failure to sign must not use the link up.
  const token = await signCallToken(calls, room, 'support', now);
  const call = { callId, appId: calls.appId, room, token };
  if (!first) return { call };
  const cookie = await claimLink(store, code, browser, now);
  // Another browser was faster.
  if (cookie === undefined) throw notFound();
  return { call, cookie };
}

/** Support pressed hang up: closes the call and tells the customer. */
export async function endCall(
  deps: Deps,
  code: string,
  browser: string | undefined,
): Promise<void> {
  const { store } = deps;
  const now = deps.clock.now();
  const joined = await findJoined(store, code, browser, now);
  // Everything that can fail comes before the delete: after it a retry
  // finds no call, and the customer would never be told.
  if (!joined || (await customerGone(deps, joined.email))) throw notFound();
  const closed = await closeCall(store, code, browser, now);
  if (!closed) throw notFound(); // another hang-up was faster
  try {
    deps.notifier.callEnded(closed.email, closed.callId);
  } catch (error) {
    // The call is closed; the customer's page closes when they leave it.
    const name = error instanceof Error ? error.name : 'unknown error';
    console.error(`call:ended not sent: ${name}`);
  }
}
