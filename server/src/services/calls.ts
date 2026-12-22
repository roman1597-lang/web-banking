// A customer's video call with support (D207-D211): one open call per
// customer, the mailed link that lets support in, and its hang-up. The
// link's code is the permission, so the store keeps only hashes.
//
// The routes' order. A customer: openCall, sign the token, then for a new
// call send the mail and markMailed (dropCall if either fails), then
// stillOpen. Support: findLink, sign, then claimLink on a first join: a
// failure to sign must leave the link working. Both of support's routes
// also check that the customer's demo account has not ended.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { CallRecord, CallTopic, Store } from '../store/store';

const MINUTE_MS = 60 * 1000;
// D10. Not in limits.ts, for the vote cap's reason (chat-votes.ts).
export const ANSWER_MINUTES = 15; // the mail states it too
const REJOIN_MINUTES = 60;
export const HANG_UP_HOURS = 24; // the cookie's life too
// Longer than a mailer waits (10 s): then the mail is not coming.
const UNSENT_MS = 30 * 1000;

const later = (now: Date, minutes: number) =>
  new Date(now.getTime() + minutes * MINUTE_MS);
// 32 random bytes as base64url: 43 letters, digits, `-` and `_`.
const secret = () => randomBytes(32).toString('base64url');
// A plain hash is enough: nobody can list the possible secrets.
const hashOf = (text: string) => createHash('sha256').update(text).digest('hex');

/** What a customer gets of their open call. */
export interface CustomerCall {
  callId: string;
  room: string;
  topic: CallTopic;
  /** Until the call ends unanswered; absent once support has joined. */
  answerWithinSeconds?: number;
}

const isOpen = (call: CallRecord, now: Date) => call.mailed && call.endsAt > now;
const unsentSince = (now: Date) => new Date(now.getTime() - UNSENT_MS);

function forCustomer(call: CallRecord, now: Date): CustomerCall {
  const { callId, room, topic, browserHash, endsAt } = call;
  // Rounded up: a call still open never says 0.
  const seconds = Math.ceil((endsAt.getTime() - now.getTime()) / 1000);
  return {
    callId,
    room,
    topic,
    ...(browserHash === undefined ? { answerWithinSeconds: seconds } : {}),
  };
}

/** Whether `openCall` would make a new call, which needs a mail: not when
 * one is open, or its mail is being sent right now. */
export async function needsNewCall(store: Store, email: string, now: Date) {
  const found = await store.currentCall(email);
  if (!found) return true;
  const beingSent = !found.mailed && found.createdAt > unsentSince(now);
  return !isOpen(found, now) && !beingSent;
}

/** The customer's open call, or a new one, which has the `link` to mail.
 * 'unsent' = another request of theirs is sending that mail right now, or
 * sent it a moment ago. */
export async function openCall(
  store: Store,
  appOrigin: string,
  customer: { email: string; topic: CallTopic },
  now: Date,
): Promise<{ call: CustomerCall; link?: string } | 'unsent'> {
  const { email, topic } = customer;
  const found = await store.currentCall(email);
  if (found && isOpen(found, now)) return { call: forCustomer(found, now) };
  // Over, or its mail never went out: make room for a new one. A call that
  // changed since it was read stays, and `putCall` below then refuses.
  await store.retireCall(email, now, unsentSince(now));
  const code = secret();
  const call: CallRecord = {
    callId: randomUUID(),
    email,
    topic,
    // D211 (K3): a new random name per call, kept here. Lowercase hex,
    // since Jitsi lowercases every room's name.
    room: randomBytes(32).toString('hex'),
    linkHash: hashOf(code),
    current: true,
    mailed: false,
    createdAt: now,
    endsAt: later(now, ANSWER_MINUTES),
    expiresAt: later(now, HANG_UP_HOURS * 60),
  };
  if (!(await store.putCall(call))) {
    // They have one after all: support joined at the last moment, or
    // another tab was first.
    const theirs = await store.currentCall(email);
    return theirs && isOpen(theirs, now) ? { call: forCustomer(theirs, now) } : 'unsent';
  }
  // After the `#`, a browser sends nothing to a server.
  return { call: forCustomer(call, now), link: `${appOrigin}/call#${code}` };
}

/** The mail went out: the call is open. False = it is gone meanwhile. */
export const markMailed = (store: Store, callId: string) =>
  store.markCallMailed(callId);

/** The mail failed: the call goes, unless support joined it. (A mailer that
 * gave up waiting may have sent the mail all the same.) */
export const dropCall = (store: Store, callId: string) =>
  store.dropUnsentCall(callId);

/** The call as it is now, asked right before a 201: support may have joined
 * or hung up since it was found. Undefined = it is not open. */
export async function stillOpen(
  store: Store,
  callId: string,
  now: Date,
): Promise<CustomerCall | undefined> {
  const call = await store.callById(callId);
  return call && isOpen(call, now) ? forCustomer(call, now) : undefined;
}

/** The call `code` opens for the browser with the cookie `browser`;
 * undefined = wrong, ended, or used by another browser. `first` = nobody
 * has joined yet, so the caller must claim it. */
export async function findLink(
  store: Store,
  code: string,
  browser: string | undefined,
  now: Date,
): Promise<
  { callId: string; room: string; email: string; first: boolean } | undefined
> {
  const call = await store.callByLink(hashOf(code), now);
  if (!call || call.endsAt <= now) return undefined;
  const { callId, room, email, browserHash } = call;
  const first = browserHash === undefined;
  if (!first && (!browser || hashOf(browser) !== browserHash)) return undefined;
  return { callId, room, email, first };
}

/** Ties the link to a browser and returns its cookie's value: `browser`
 * when that cookie already opened another live link, so one phone can hold
 * two customers' calls (D210), else a new one. Undefined = another join
 * came first, or the link has ended. */
export async function claimLink(
  store: Store,
  code: string,
  browser: string | undefined,
  now: Date,
): Promise<string | undefined> {
  const known = browser && (await store.browserHasCall(hashOf(browser), now));
  const cookie = known ? browser : secret();
  const claimed = await store.claimCall(hashOf(code), hashOf(cookie), now, {
    endsAt: later(now, REJOIN_MINUTES),
    expiresAt: later(now, HANG_UP_HOURS * 60),
  });
  return claimed ? cookie : undefined;
}

/** The call this browser joined and may still hang up, for 24 hours. */
export async function findJoined(
  store: Store,
  code: string,
  browser: string | undefined,
  now: Date,
): Promise<{ callId: string; email: string } | undefined> {
  const call = await store.callByLink(hashOf(code), now);
  if (!call || !browser || call.browserHash !== hashOf(browser)) return undefined;
  return { callId: call.callId, email: call.email };
}

/** Support hung up: removes the call and returns whose it was. Undefined =
 * there is nothing of this browser's to close. */
export async function closeCall(
  store: Store,
  code: string,
  browser: string | undefined,
  now: Date,
): Promise<{ callId: string; email: string } | undefined> {
  const joined = await findJoined(store, code, browser, now);
  // Of two hang-ups at once, one removes it and tells the customer.
  return joined && (await store.removeCall(joined.callId)) ? joined : undefined;
}
