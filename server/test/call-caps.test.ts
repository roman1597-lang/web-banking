// The call caps (D201) on the in-memory replica set, called below HTTP:
// 10 calls per account per hour; per 30 days, 20 demo accounts and 25
// accounts in all. An account takes its place once, however often it calls.

import { beforeEach, describe, expect, it } from '@jest/globals';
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
  it('an account: 10 calls pass, the 11th waits for the hour', async () => {
    for (let i = 0; i < 10; i += 1) await call('a@example.com', false);
    await expect(call('a@example.com', false)).rejects.toMatchObject(
      refused(HOUR_MS / 1000),
    );
    // Its hour over, it calls again; another account never waited.
    await call('a@example.com', false, T0 + HOUR_MS);
    await call('b@example.com', false);
  });

  it('20 demo accounts pass, the 21st waits; the 20 call again', async () => {
    await callers(20, true);
    await expect(call('late@example.com', true)).rejects.toMatchObject(
      refused(MONTH_MS / 1000),
    );
    // A caller already counted takes no second place.
    await call('demo-0@example.com', true, T0 + HOUR_MS);
    // The first places are free again after 30 days.
    await call('late@example.com', true, T0 + MONTH_MS);
  });

  it('visitors at 20 leave 5 places for real accounts, then none', async () => {
    await callers(20, true);
    await callers(5, false);
    await expect(call('sixth@example.com', false)).rejects.toMatchObject(
      refused(MONTH_MS / 1000),
    );
  });

  it('a refused call keeps no count', async () => {
    await callers(20, true);
    for (let i = 0; i < 11; i += 1) {
      // Still the monthly cap each time, never the hourly one.
      await expect(call('late@example.com', true)).rejects.toMatchObject(
        refused(MONTH_MS / 1000),
      );
    }
    // The site's count took none of them either: 5 places are left.
    await callers(5, false);
  });
});
