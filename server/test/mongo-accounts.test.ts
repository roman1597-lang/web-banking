// The MongoDB store's account half (D100) on the in-memory replica set.
// These call the store directly, below HTTP, to test the compare-and-set
// writes and the unique index themselves.

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { Connection } from 'mongoose';
import { createMongoStore } from '../src/store/mongo/store';
import { type Account, newVersion, type Store } from '../src/store/store';
import { reopen, testDatabase } from './mongo';

// A verified account; each test gives it its own email.
function account(email: string): Account {
  return {
    email,
    verified: true,
    balanceAgorot: 523_000,
    passwordHash: '$argon2id$test-only',
    phone: '+972501234567',
    version: newVersion(),
  };
}

describe('mongo store: accounts', () => {
  let connection: Connection;
  let store: Store;

  beforeAll(async () => {
    connection = await testDatabase();
    store = await createMongoStore(connection);
  });

  afterAll(async () => {
    await connection.close();
  });

  it('stores an account and reads it back after a reconnect', async () => {
    const dana = account('dana@example.com');
    expect(await store.swapAccount(dana.email, undefined, dana)).toBe(true);
    // A second connection = what the server sees after a restart: the
    // data is in the database, not in this process.
    const again = await reopen(connection);
    const read = await (await createMongoStore(again)).getAccount(dana.email);
    await again.close();
    // `toEqual` = same fields and values; no `_id`, no `__v` leaks out.
    expect(read).toEqual(dana);
  });

  it('lets one of two racing sign-ups of an email win', async () => {
    const first = account('race@example.com');
    const second = account('race@example.com');
    // Both start before either finishes: the unique index decides.
    const results = await Promise.all([
      store.swapAccount(first.email, undefined, first),
      store.swapAccount(second.email, undefined, second),
    ]);
    expect(results.sort()).toEqual([false, true]);
  });

  it('refuses a write based on a stale version', async () => {
    const old = account('stale@example.com');
    await store.swapAccount(old.email, undefined, old);
    const winner = { ...old, balanceAgorot: 1, version: newVersion() };
    expect(await store.swapAccount(old.email, old, winner)).toBe(true);
    // `old` is now stale: its version is no longer the stored one.
    const loser = { ...old, balanceAgorot: 2, version: newVersion() };
    expect(await store.swapAccount(old.email, old, loser)).toBe(false);
    expect(await store.swapAccount(old.email, old, undefined)).toBe(false);
    expect(await store.getAccount(old.email)).toEqual(winner);
  });

  it('refuses a balance that is not whole agorot (D4)', async () => {
    const odd = { ...account('odd@example.com'), balanceAgorot: 10.5 };
    await expect(
      store.swapAccount(odd.email, undefined, odd),
    ).rejects.toThrow(/whole number/);
    expect(await store.getAccount(odd.email)).toBeUndefined();
  });
  it('verify: a failed token write leaves the account unchanged (D101)', async () => {
    const before = { ...account('tx@example.com'), verified: false };
    await store.swapAccount(before.email, undefined, before);
    const token = { hash: 'h-tx', email: before.email, expiresAt: new Date() };
    await store.putRefreshToken(token); // the same hash again will fail
    const verified = { ...before, verified: true, version: newVersion() };
    // The token's unique index refuses the duplicate inside the transaction,
    // so the account write is rolled back too.
    await expect(
      store.swapAccount(before.email, before, verified, token),
    ).rejects.toThrow();
    expect(await store.getAccount(before.email)).toEqual(before);
  });
});
