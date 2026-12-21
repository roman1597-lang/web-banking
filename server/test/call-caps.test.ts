// The call caps (D201) on the in-memory replica set, called below HTTP:
// 20 calls per account per hour; per 30 days, 22 demo accounts and 25
// accounts in all. An account holds one place, however often it calls,
// until 30 days after its last call.

import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { countCall } from '../src/services/call-caps';
import type { Store } from '../src/store/store';
import { fileStore } from './mongo';

// Far in the future: the TTL monitor deletes by the real clock.
const T0 = Date.parse('2100-01-01T12:00:00.000Z');
const HOUR_MS = 60 * 60 * 1000;
const MONTH_MS = 30 * 24 * HOUR_MS;

let store: Store;

beforeEach(async () => {
  const file = await fileStore();
  store = file.store;
  await file.connection.collection('loginattempts').deleteMany({});
  await file.connection.collection('callplaces').deleteMany({});
});

const call = (email: string, demo: boolean, at = T0) =>
  countCall(store, { email, demo }, new Date(at));

/** One call each from `count` new accounts, one after another. */
async function callers(count: number, demo: boolean): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await call(`${demo ? 'demo' : 'real'}-${i}@example.com`, demo);
  }
}

const refused = (retryAfter: number) => ({
  status: 429,
  code: 'TOO_MANY_CALLS',
  headers: { 'Retry-After': String(retryAfter) },
});

describe('the call caps (D201)', () => {
  it('an account: 20 calls pass, the 21st waits for the hour', async () => {
    for (let i = 0; i < 20; i += 1) await call('a@example.com', false);
    await expect(call('a@example.com', false)).rejects.toMatchObject(
      refused(HOUR_MS / 1000),
    );
    // Its hour over, it calls again; another account never waited.
    await call('a@example.com', false, T0 + HOUR_MS);
    await call('b@example.com', false);
  });

  it('22 demo accounts pass, the 23rd waits; the 22 call again', async () => {
    await callers(22, true);
    await expect(call('late@example.com', true)).rejects.toMatchObject(
      refused(MONTH_MS / 1000),
    );
    // A caller already counted takes no second place.
    await call('demo-0@example.com', true, T0 + HOUR_MS);
    // The first places are free again after 30 days.
    await call('late@example.com', true, T0 + MONTH_MS);
  });

  it('visitors at 22 leave 3 places for real accounts, then none', async () => {
    await callers(22, true);
    await callers(3, false);
    await expect(call('fourth@example.com', false)).rejects.toMatchObject(
      refused(MONTH_MS / 1000),
    );
  });

  it('a refused call keeps no count', async () => {
    await callers(22, true);
    for (let i = 0; i < 21; i += 1) {
      // Still the monthly cap each time, never the hourly one.
      await expect(call('late@example.com', true)).rejects.toMatchObject(
        refused(MONTH_MS / 1000),
      );
    }
    // The site's count took none of them either: 3 places are left.
    await callers(3, false);
  });

  it('a call renews the place; an old caller needs a new one', async () => {
    await callers(25, false);
    // Day 29: one of them calls again. Day 30: the other 24 places end.
    const day = 24 * HOUR_MS;
    await call('real-0@example.com', false, T0 + 29 * day);
    for (let i = 0; i < 24; i += 1) {
      await call(`new-${i}@example.com`, false, T0 + 30 * day);
    }
    // 25 again. real-1's place ended, and real-0's is the first to end.
    await expect(
      call('real-1@example.com', false, T0 + 30 * day),
    ).rejects.toMatchObject(refused((29 * day) / 1000));
  });

  it('both caps full: a demo waits for a demo place, not a real one', async () => {
    const day = 24 * HOUR_MS;
    await callers(3, false); // day 0: these places end first
    for (let i = 0; i < 22; i += 1) {
      await call(`demo-${i}@example.com`, true, T0 + 20 * day);
    }
    // Asked on day 21: the demo places end on day 50, 29 days later.
    await expect(
      call('late@example.com', true, T0 + 21 * day),
    ).rejects.toMatchObject(refused((29 * day) / 1000));
  });

  it('calls at once: one place per account, and never a 26th', async () => {
    // One account, 10 calls at once, on an empty database: 10 pass, and
    // 24 places are left.
    await Promise.all(
      Array.from({ length: 10 }, () => call('one@example.com', false)),
    );
    // 30 new accounts at once for the 24 places: exactly 24 get in.
    const results = await Promise.allSettled(
      Array.from({ length: 30 }, (_, i) => call(`n${i}@example.com`, false)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(24);
  });

  it('a full site refuses a demo; a database error counts nothing', async () => {
    await callers(24, false);
    const place = jest
      .spyOn(store, 'takeCallPlace')
      .mockRejectedValueOnce(new Error('database down'));
    await expect(call('late@example.com', true)).rejects.toThrow('down');
    place.mockRestore();
    // The failed call left no hourly count: 20 more pass, the first of
    // them taking the 25th place.
    for (let i = 0; i < 20; i += 1) await call('late@example.com', true);
    await expect(call('demo@example.com', true)).rejects.toMatchObject({
      ...refused(MONTH_MS / 1000),
      message: 'Video calls have reached their monthly limit.',
    });
  });
});
