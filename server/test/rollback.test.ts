// rollBackUnsentCode (D93, WB-43): a failed mail puts back the earlier
// sign-up. When every undo loses its race, the unsent code stays and a
// retry waits out the 60 s resend window (D10), so the server log must say
// so instead of giving up silently. A newer write that owns the record is
// normal, not a failure: no warning then.

// `describe` / `it` / `expect` / `jest` = Jest test words; `afterEach` runs
// after every test.
import { afterEach, describe, expect, it, jest } from '@jest/globals';
// `type` = a shape only, nothing runs.
import { type Account } from '../src/store/store';
import { rollBackUnsentCode } from '../src/services/rollback';

const email = 'dana@example.com';

// An unverified account holding a pending sign-up, at a given version.
function pendingAccount(version: string, passcodeHash = 'code-1'): Account {
  const sentAt = new Date('2026-11-25T10:00:00Z');
  return {
    email,
    verified: false,
    balanceAgorot: 0,
    pending: {
      passwordHash: 'pw-hash',
      phone: '0501234567',
      passcodeHash,
      sentAt,
      expiresAt: new Date(sentAt.getTime() + 5 * 60_000), // 5 minutes later
      triesLeft: 5,
    },
    version,
  };
}

// A store with only the two calls the rollback uses. `jest.fn` records
// each call; `swap` says whether a swap wins, `reread` what a re-read sees.
function fakeStore(swap: boolean, reread: () => Account) {
  return {
    getAccount: jest.fn(async () => reread()),
    swapAccount: jest.fn(async () => swap),
  };
}

// `spyOn(...).mockImplementation` = record console.warn, print nothing.
const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
// Braces: the hook returns nothing (Jest reads a returned value).
afterEach(() => {
  warn.mockClear();
});

describe('rollBackUnsentCode (D93, WB-43)', () => {
  it('a winning undo returns quietly', async () => {
    const store = fakeStore(true, () => pendingAccount('v2'));
    await rollBackUnsentCode(store, email, pendingAccount('v1'), undefined);
    expect(store.swapAccount).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('3 lost races: gives up, warns once, the email stays out', async () => {
    // Each re-read finds our sign-up again under a newer version: a verify
    // try wrote first (it only counts a try).
    let reads = 0;
    const store = fakeStore(false, () => pendingAccount(`v${(reads += 1)}`));
    await rollBackUnsentCode(store, email, pendingAccount('v0'), undefined);
    expect(store.swapAccount).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledTimes(1);
    // `String(...)` = the warning's text; no address in a server log.
    expect(String(warn.mock.calls[0]?.[0])).not.toContain(email);
  });

  it('the last re-read finds a newer sign-up: no warning', async () => {
    // Reads 1-2 still hold our code; read 3 holds another request's.
    let reads = 0;
    // `a ? b : c` = b when a is true, else c.
    const store = fakeStore(false, () =>
      (reads += 1) < 3
        ? pendingAccount(`v${reads}`)
        : pendingAccount('v9', 'code-2'),
    );
    await rollBackUnsentCode(store, email, pendingAccount('v0'), undefined);
    expect(store.swapAccount).toHaveBeenCalledTimes(3);
    expect(warn).not.toHaveBeenCalled();
  });

  it('a newer sign-up owns the record: stops, no warning', async () => {
    // The re-read holds another request's code: that write stays.
    const store = fakeStore(false, () => pendingAccount('v9', 'code-2'));
    await rollBackUnsentCode(store, email, pendingAccount('v1'), undefined);
    expect(store.swapAccount).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });
});
