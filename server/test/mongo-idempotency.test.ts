// D64 "kept 24 h": a used Idempotency-Key answers with its first transfer
// for 24 hours after that transfer, and then it is gone. MongoDB's TTL
// monitor deletes old keys only about once a minute, so these tests also
// pin the edge: 1 s before 24 h replays, 1 s after is a new transfer.

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { Types, type Connection } from 'mongoose';
import { createMongoStore } from '../src/store/mongo/store';
import { newVersion, type Store, type Transfer } from '../src/store/store';
import { testDatabase } from './mongo';

const FROM = 'key-sender@example.com';
const TO = 'key-receiver@example.com';
const DAY_MS = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
const NOW = Date.now(); // the "now" of each repeat below

// A ₪1 transfer from FROM to TO, made at `createdAt`.
const transfer = (createdAt: Date): Transfer => ({
  id: new Types.ObjectId().toHexString(),
  fromEmail: FROM,
  toEmail: TO,
  amountAgorot: 100,
  createdAt,
});

describe('mongo store: an Idempotency-Key is kept 24 h (D64)', () => {
  let connection: Connection;
  let store: Store;

  beforeAll(async () => {
    connection = await testDatabase();
    store = await createMongoStore(connection);
    for (const email of [FROM, TO]) {
      const account = {
        email,
        verified: true,
        balanceAgorot: 100_000,
        version: newVersion(),
      };
      await store.swapAccount(email, undefined, account);
    }
  });

  afterAll(async () => {
    await connection.close();
  });

  it('the TTL index deletes a key 86,400 s after its transfer', async () => {
    const indexes = await connection.collection('idempotencykeys').indexes();
    const ttl = indexes.find((index) => index.key['createdAt'] === 1);
    expect(ttl?.expireAfterSeconds).toBe(86_400);
  });

  it('a repeat 1 s before 24 h answers with the first transfer', async () => {
    const first = transfer(new Date(NOW - DAY_MS + 1000));
    expect(await store.transfer(first, 'key-fresh')).toBe('done');
    const again = await store.transfer(transfer(new Date(NOW)), 'key-fresh');
    expect(again).toEqual({ replayed: expect.objectContaining({ id: first.id }) });
  });

  it('a repeat 1 s after 24 h is a new transfer', async () => {
    const first = transfer(new Date(NOW - DAY_MS - 1000));
    expect(await store.transfer(first, 'key-old')).toBe('done');
    expect(await store.transfer(transfer(new Date(NOW)), 'key-old')).toBe('done');
    // The key now names the new transfer: a repeat replays that one.
    const keys = connection.collection('idempotencykeys');
    expect(await keys.countDocuments({ key: 'key-old' })).toBe(1);
  });
});
