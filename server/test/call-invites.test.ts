// The mailed link to a demo call (D205) on the in-memory replica set,
// called below HTTP: 15 minutes for the first join, which ties the link to
// one browser; then that browser alone, for 60 minutes from that join.

import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from '@jest/globals';
import {
  claimInvite,
  findInvite,
  makeInvite,
  takeMail,
} from '../src/services/call-invites';
import type { Store } from '../src/store/store';
import { TEST_APP_ORIGIN } from './helpers';
import { fileStore } from './mongo';

// Far in the future: the TTL monitor deletes by the real clock.
const T0 = Date.parse('2100-01-01T12:00:00.000Z');
const MINUTE_MS = 60 * 1000;
const at = (minutes: number, ms = 0) =>
  new Date(T0 + minutes * MINUTE_MS + ms);

let store: Store;
let code: string;

beforeEach(async () => {
  const file = await fileStore();
  store = file.store;
  await file.connection.collection('callinvites').deleteMany({});
  await file.connection.collection('callmails').deleteMany({});
  const link = await makeInvite(store, TEST_APP_ORIGIN, 'transfer-1', at(0));
  // `<APP_ORIGIN>/call#<code>`, the code 32 bytes as base64url.
  expect(link).toMatch(
    new RegExp(`^${TEST_APP_ORIGIN}/call#[A-Za-z0-9_-]{43}$`),
  );
  code = link.split('#')[1] ?? '';
});

describe('a mailed link (D205)', () => {
  it('first join until 15 minutes; not at 15 minutes', async () => {
    const found = { transactionId: 'transfer-1', first: true };
    expect(await findInvite(store, code, undefined, at(15, -1))).toEqual(found);
    expect(await findInvite(store, code, undefined, at(15))).toBeUndefined();
    expect(await claimInvite(store, code, at(15))).toBeUndefined();
    // Looking never uses it up.
    expect(await claimInvite(store, code, at(15, -1))).toMatch(/^[\w-]{43}$/);
  });

  it('then only the browser that joined, for 60 minutes', async () => {
    const browser = await claimInvite(store, code, at(10));
    const again = { transactionId: 'transfer-1', first: false };
    expect(await findInvite(store, code, browser, at(70, -1))).toEqual(again);
    expect(await findInvite(store, code, browser, at(70))).toBeUndefined();
    // No cookie, or another one: used up.
    expect(await findInvite(store, code, undefined, at(11))).toBeUndefined();
    expect(await findInvite(store, code, 'other', at(11))).toBeUndefined();
    // Nobody claims it a second time, the same browser included.
    expect(await claimInvite(store, code, at(11))).toBeUndefined();
  });

  it('ten first joins at once: one browser gets it', async () => {
    const all = await Promise.all(
      Array.from({ length: 10 }, () => claimInvite(store, code, at(1))),
    );
    expect(all.filter((cookie) => cookie !== undefined)).toHaveLength(1);
  });

  it('a wrong code finds nothing; neither secret is stored', async () => {
    expect(await findInvite(store, 'wrong', undefined, at(1))).toBeUndefined();
    const browser = await claimInvite(store, code, at(1));
    const { connection } = await fileStore();
    const sha256 = (text = '') =>
      createHash('sha256').update(text).digest('hex');
    // The whole document: only hashes, and nothing beside them.
    expect(await connection.collection('callinvites').find().toArray()).toEqual([
      {
        _id: expect.anything(),
        hash: sha256(code),
        browserHash: sha256(browser),
        transactionId: 'transfer-1',
        expiresAt: at(61),
      },
    ]);
  });
});

describe('one mail an hour per calling account (D202)', () => {
  const a = 'demo-a@example.com';

  it('the next one after 60 minutes; another account has its own', async () => {
    expect(await takeMail(store, a, at(0))).toBeDefined();
    expect(await takeMail(store, a, at(60, -1))).toBeUndefined();
    expect(await takeMail(store, 'demo-b@example.com', at(1))).toBeDefined();
    expect(await takeMail(store, a, at(60))).toBeDefined();
  });

  it('calls at once: exactly one mails, first ever and later', async () => {
    for (const minutes of [0, 60]) {
      const all = await Promise.all(
        Array.from({ length: 10 }, () => takeMail(store, a, at(minutes))),
      );
      expect(all.filter((undo) => undo !== undefined)).toHaveLength(1);
    }
  });

  it('a failed mail gives the hour back', async () => {
    const undo = await takeMail(store, a, at(0));
    await undo?.();
    expect(await takeMail(store, a, at(1))).toBeDefined();
    // A late undo of the first claim leaves the second one alone.
    await undo?.();
    expect(await takeMail(store, a, at(2))).toBeUndefined();
  });
});
