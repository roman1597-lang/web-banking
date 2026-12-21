// The mailed link to a demo call (D205; spec `joinInvitedCall`). Its code
// is the permission, so the store keeps only hashes. The route's order:
// findInvite, then sign the token, then claimInvite on a first join: a
// failure to sign must leave the link working.

import { createHash, randomBytes } from 'node:crypto';
import type { Store } from '../store/store';

const MINUTE_MS = 60 * 1000;
// D10. Not in limits.ts, for the vote cap's reason (chat-votes.ts).
export const INVITE_MINUTES = 15; // the mail states it too
const JOINED_MS = 60 * MINUTE_MS;

// 32 random bytes as base64url: 43 letters, digits, `-` and `_`.
const secret = () => randomBytes(32).toString('base64url');
// A plain hash is enough: nobody can list the possible secrets.
const hashOf = (text: string) => createHash('sha256').update(text).digest('hex');

/** Saves a new link to the call about `transactionId`; returns it. */
export async function makeInvite(
  store: Store,
  appOrigin: string,
  transactionId: string,
  now: Date,
): Promise<string> {
  const code = secret();
  await store.putCallInvite({
    hash: hashOf(code),
    transactionId,
    expiresAt: new Date(now.getTime() + INVITE_MINUTES * MINUTE_MS),
  });
  // After the `#`, a browser sends nothing to a server.
  return `${appOrigin}/call#${code}`;
}

/** What `code` opens for the browser with the cookie `browser`; undefined =
 * wrong, ended, or used by another browser. `first` = nobody has joined
 * yet, so the caller must claim it. */
export async function findInvite(
  store: Store,
  code: string,
  browser: string | undefined,
  now: Date,
): Promise<{ transactionId: string; first: boolean } | undefined> {
  const invite = await store.getCallInvite(hashOf(code), now);
  if (!invite) return undefined;
  const { transactionId, browserHash } = invite;
  if (browserHash === undefined) return { transactionId, first: true };
  if (browser === undefined || hashOf(browser) !== browserHash) {
    return undefined;
  }
  return { transactionId, first: false };
}

/** Ties the link to a new browser cookie and returns the cookie's value;
 * undefined = another join came first, or the link has ended. */
export async function claimInvite(
  store: Store,
  code: string,
  now: Date,
): Promise<string | undefined> {
  const browser = secret();
  const claimed = await store.claimCallInvite(
    hashOf(code),
    hashOf(browser),
    now,
    new Date(now.getTime() + JOINED_MS),
  );
  return claimed ? browser : undefined;
}
