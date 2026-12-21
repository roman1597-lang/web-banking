// Transfers on MongoDB (D15): each one is a transaction. These call the
// store directly, so 50 transfers can start at the same moment.

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { Types, type Connection } from 'mongoose';
import { createMongoStore } from '../src/store/mongo/store';
import { newVersion, type Store, type Transfer } from '../src/store/store';
import { testDatabase } from './mongo';

const EMAILS = ['a@example.com', 'b@example.com', 'c@example.com'];
const START = 100_000; // 1,000 shekels each, in agorot (D4)

function transfer(from: string, to: string, amountAgorot: number): Transfer {
  return {
    id: new Types.ObjectId().toHexString(),
    fromEmail: from,
    toEmail: to,
    amountAgorot,
    createdAt: new Date(),
  };
}

describe('mongo store: transfers (D15)', () => {
  let connection: Connection;
  let store: Store;

  async function balances(): Promise<number[]> {
    const accounts = await Promise.all(EMAILS.map((e) => store.getAccount(e)));
    return accounts.map((a) => a?.balanceAgorot ?? Number.NaN);
  }

  beforeAll(async () => {
    connection = await testDatabase();
    store = await createMongoStore(connection);
    for (const email of EMAILS) {
      const account = {
        email,
        verified: true,
        balanceAgorot: START,
        version: newVersion(),
      };
      await store.swapAccount(email, undefined, account);
    }
  });

  afterAll(async () => {
    await connection.close();
  });

  it('keeps the total over 50 parallel transfers; none goes negative', async () => {
    // a and b each send 25 transfers to c, up to 30,000 agorot each: far
    // more than their 100,000, so many must be refused for a low balance.
    const all = Array.from({ length: 50 }, (_, i) =>
      transfer(EMAILS[i % 2]!, EMAILS[2]!, 1 + ((i * 7919) % 30_000)),
    );
    const results = await Promise.all(all.map((t) => store.transfer(t)));
    const after = await balances();
    expect(after.reduce((x, y) => x + y, 0)).toBe(START * EMAILS.length);
    for (const b of after) expect(b).toBeGreaterThanOrEqual(0);
    expect(results).toContain('INSUFFICIENT_FUNDS');
    // Every 'done' left exactly one record; every refusal left none.
    const done = results.filter((r) => r === 'done').length;
    expect(await connection.collection('transfers').countDocuments()).toBe(
      done,
    );
  });

  it('a refused transfer moves no money and records nothing', async () => {
    const before = await balances();
    const count = await connection.collection('transfers').countDocuments();
    const huge = transfer(EMAILS[0]!, EMAILS[1]!, START * 10);
    expect(await store.transfer(huge)).toBe('INSUFFICIENT_FUNDS');
    const ghost = transfer(EMAILS[0]!, 'nobody@example.com', 1);
    expect(await store.transfer(ghost)).toBe('RECEIVER_NOT_FOUND');
    expect(await balances()).toEqual(before);
    expect(await connection.collection('transfers').countDocuments()).toBe(
      count,
    );
  });

  it('one transfer by its id; undefined for any other text', async () => {
    const made = transfer(EMAILS[2]!, EMAILS[0]!, 1);
    expect(await store.transfer(made)).toBe('done');
    expect(await store.transferById(made.id)).toEqual(made);
    // An unknown id, then texts that are no id: 12 letters (which MongoDB's
    // own check would accept as an id), nothing, and an operator's name.
    const unknown = new Types.ObjectId().toHexString();
    for (const id of [unknown, 'twelve-chars', '', '$ne']) {
      expect(await store.transferById(id)).toBeUndefined();
    }
  });
});
