// The mailed link to a call (D205, D208-D210) on the in-memory replica
// set, called below HTTP: 15 minutes for the first join, which ties the
// link to one browser; then that browser alone, for 60 minutes from that
// join, and its hang-up for 24 hours.

import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from '@jest/globals';
import {
  claimLink, closeCall, dropCall, findLink, markMailed, openCall,
} from '../src/services/calls';
import type { Store } from '../src/store/store';
import { at, codeOf, emptyCalls } from './call-helpers';
import { TEST_APP_ORIGIN } from './helpers';
import { fileStore } from './mongo';

let store: Store;
beforeEach(async () => {
  store = await emptyCalls();
});

/** A mailed call of `email` at `minutes`; returns it and its code. */
async function mailed(email = 'dana@example.com', minutes = 0) {
  const made = await openCall(
    store, TEST_APP_ORIGIN, { email, topic: 'account' }, at(minutes),
  );
  if (made === 'unsent') throw new Error('no call');
  // 32 random bytes as base64url.
  expect(made.link).toMatch(new RegExp(`^${TEST_APP_ORIGIN}/call#[\\w-]{43}$`));
  await markMailed(store, made.call.callId);
  return { ...made.call, email, code: codeOf(made.link) };
}

describe('the mailed link', () => {
  it('first join until 15 minutes; looking never uses it up', async () => {
    const { callId, room, email, code } = await mailed();
    const found = { callId, room, email, first: true };
    expect(await findLink(store, code, undefined, at(15, -1))).toEqual(found);
    expect(await findLink(store, code, undefined, at(15))).toBeUndefined();
    expect(await claimLink(store, code, undefined, at(15))).toBeUndefined();
    expect(await claimLink(store, code, undefined, at(15, -1))).toMatch(/^[\w-]{43}$/);
    expect(await findLink(store, 'wrong', undefined, at(1))).toBeUndefined();
  });

  it('then only the browser that joined, for 60 minutes', async () => {
    const { code } = await mailed();
    const browser = await claimLink(store, code, undefined, at(10));
    expect(await findLink(store, code, browser, at(70, -1))).toMatchObject({ first: false });
    expect(await findLink(store, code, browser, at(70))).toBeUndefined();
    // No cookie, or another one: used up, and nobody claims it again.
    expect(await findLink(store, code, undefined, at(11))).toBeUndefined();
    expect(await findLink(store, code, 'other', at(11))).toBeUndefined();
    expect(await claimLink(store, code, browser, at(11))).toBeUndefined();
  });

  it('ten first joins at once: one browser gets it', async () => {
    const { code } = await mailed();
    const all = await Promise.all(
      Array.from({ length: 10 }, () => claimLink(store, code, undefined, at(1))),
    );
    expect(all.filter((cookie) => cookie !== undefined)).toHaveLength(1);
  });

  it('two customers from one phone: the browser keeps its cookie (D210)', async () => {
    const [one, two, three] = [
      await mailed(), await mailed('omer@example.com'), await mailed('noa@example.com'),
    ];
    const browser = await claimLink(store, one.code, undefined, at(1));
    expect(await claimLink(store, two.code, browser, at(2))).toBe(browser);
    expect(await findLink(store, one.code, browser, at(3))).toMatchObject({ callId: one.callId });
    // After the 60 minutes the hang-up still needs it, so it stays theirs.
    const four = await mailed('tal@example.com', 100);
    expect(await claimLink(store, four.code, browser, at(101))).toBe(browser);
    // A cookie we never made is not taken over: the join works, with ours.
    const ours = await claimLink(store, three.code, 'made-up', at(2));
    expect(ours).toMatch(/^[\w-]{43}$/);
    expect(ours).not.toBe(browser);
  });

  it('neither secret is stored', async () => {
    const { code } = await mailed();
    const browser = await claimLink(store, code, undefined, at(1));
    const { connection } = await fileStore();
    const [doc] = await connection.collection('calls').find().toArray();
    const sha256 = (text = '') => createHash('sha256').update(text).digest('hex');
    expect(doc).toMatchObject({ linkHash: sha256(code), browserHash: sha256(browser) });
    for (const secret of [code, browser ?? '-'])
      expect(JSON.stringify(doc)).not.toContain(secret);
  });
});

describe('the hang-up (D209)', () => {
  it('closes the call, once, and only from the browser that joined', async () => {
    const { callId, email, code } = await mailed();
    expect(await closeCall(store, code, undefined, at(1))).toBeUndefined(); // nobody joined
    const browser = await claimLink(store, code, undefined, at(1));
    expect(await closeCall(store, code, 'other', at(2))).toBeUndefined();
    expect(await closeCall(store, code, browser, at(2))).toEqual({ callId, email });
    expect(await closeCall(store, code, browser, at(2))).toBeUndefined();
    expect(await findLink(store, code, browser, at(2))).toBeUndefined();
    expect((await mailed()).callId).not.toBe(callId); // open to a new one
  });

  it('works for 24 hours from the join, beside a newer call', async () => {
    const day = 24 * 60;
    const [a, b] = [await mailed(), await mailed('omer@example.com')];
    const browser = await claimLink(store, a.code, undefined, at(10));
    await claimLink(store, b.code, browser, at(10));
    const newer = await mailed(a.email, 80); // past the 60 minutes
    expect(await closeCall(store, a.code, browser, at(10 + day, -1))).toEqual({
      callId: a.callId, email: a.email,
    });
    expect(await closeCall(store, b.code, browser, at(10 + day))).toBeUndefined();
    expect(await findLink(store, newer.code, undefined, at(81))).toBeDefined();
  });

  it('a call whose mail failed is dropped, and leaves the next one free', async () => {
    const made = await openCall(
      store, TEST_APP_ORIGIN, { email: 'dana@example.com', topic: 'other' }, at(0),
    );
    if (made === 'unsent') throw new Error('no call');
    await dropCall(store, made.call.callId);
    expect(await findLink(store, codeOf(made.link), undefined, at(1))).toBeUndefined();
    expect((await mailed()).callId).not.toBe(made.call.callId);
  });
});
