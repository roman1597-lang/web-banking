// One open call per customer (D207-D210, K3 = D211) on the in-memory
// replica set, called below HTTP: starting, returning, the ends, and a
// mail that never went out. The link's side is in call-link.test.ts.

import { beforeEach, describe, expect, it } from '@jest/globals';
import { claimLink, findLink, markMailed, openCall, stillOpen } from '../src/services/calls';
import type { Store } from '../src/store/store';
import { at, codeOf, emptyCalls } from './call-helpers';
import { TEST_APP_ORIGIN } from './helpers';

const DANA = 'dana@example.com';
let store: Store;
beforeEach(async () => {
  store = await emptyCalls();
});

const open = (minutes: number, email = DANA, ms = 0) =>
  openCall(store, TEST_APP_ORIGIN, { email, topic: 'transfer' }, at(minutes, ms));
/** A new call whose mail went out. */
async function mailed(minutes: number, email = DANA) {
  const made = await open(minutes, email);
  if (made === 'unsent' || !made.link) throw new Error('not a new call');
  expect(await markMailed(store, made.call.callId)).toBe(true);
  return { ...made.call, code: codeOf(made.link) };
}

describe("a customer's open call", () => {
  it('a new one: a random room, and a link for the mail', async () => {
    const [mine, theirs] = [await mailed(0), await mailed(0, 'omer@example.com')];
    // 32 random bytes as lowercase hex (K3): Jitsi lowercases every name.
    expect(mine.room).toMatch(/^[0-9a-f]{64}$/);
    expect(theirs.room).not.toBe(mine.room);
    expect(theirs.callId).not.toBe(mine.callId);
    expect(mine.answerWithinSeconds).toBe(900);
  });

  it('pressing again: the same call and topic, no new link, less time left', async () => {
    const { callId, room } = await mailed(0);
    const again = await openCall(
      store, TEST_APP_ORIGIN, { email: DANA, topic: 'other' }, at(5),
    );
    expect(again).toEqual({
      call: { callId, room, topic: 'transfer', answerWithinSeconds: 600 },
    });
  });

  it('nobody joins: over at 15 minutes, and the next press is a new call', async () => {
    const first = await mailed(0);
    expect(await stillOpen(store, first.callId, at(15, -1))).toBe(true);
    expect(await stillOpen(store, first.callId, at(15))).toBe(false);
    const next = await mailed(15);
    expect(next.callId).not.toBe(first.callId);
    expect(next.room).not.toBe(first.room);
  });

  it('support joined at 10: open until 70, with no limit to answer in', async () => {
    const first = await mailed(0);
    await claimLink(store, first.code, undefined, at(10));
    expect(await open(70, DANA, -1)).toEqual({
      call: { callId: first.callId, room: first.room, topic: 'transfer' },
    });
    expect((await mailed(70)).callId).not.toBe(first.callId);
  });

  it('ten first presses at once: one call, the others are told to wait', async () => {
    const all = await Promise.all(Array.from({ length: 10 }, () => open(0)));
    const made = all.filter((one) => one !== 'unsent');
    expect(made).toHaveLength(1);
    expect(made[0]?.link).toBeDefined();
  });

  it('a mail still being sent: wait; unsent for 30 seconds: a new call', async () => {
    const stuck = await open(0);
    expect(await open(0, DANA, 29_999)).toBe('unsent');
    const next = await open(0, DANA, 30_000);
    if (stuck === 'unsent' || next === 'unsent') throw new Error('no call');
    expect(next.call.callId).not.toBe(stuck.call.callId);
    // The dead one's link opens nothing, should its mail arrive after all.
    expect(
      await findLink(store, codeOf(stuck.link), undefined, at(1)),
    ).toBeUndefined();
    expect(await markMailed(store, stuck.call.callId)).toBe(false);
  });
});
