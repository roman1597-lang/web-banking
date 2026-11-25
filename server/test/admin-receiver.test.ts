// Admin script (D123, his pick 2026-11-25): Resend's test sender mails only
// the account owner, so the deployed site's second account cannot verify
// by passcode. addReceiver creates it verified, with a random password
// nobody knows: it can receive money, and no one can log in as it.
import { describe, expect, it } from '@jest/globals';
import { addReceiver } from '../src/admin/add-receiver';
import { loggedIn } from './session';
import { account, send } from './transfer-helpers';

describe('addReceiver (D123)', () => {
  it('creates a verified account that can receive a transfer', async () => {
    const { app, store, access } = await loggedIn();
    // Mixed case on purpose: emails are stored lowercase (D62).
    expect(await addReceiver(store, 'Receiver@Example.com')).toBe('created');
    const saved = await store.getAccount('receiver@example.com');
    expect(saved?.verified).toBe(true);
    // D90: a random start of whole shekels, ₪1,000-10,000.
    const start = saved?.balanceAgorot ?? 0;
    expect(start % 100).toBe(0);
    expect(start).toBeGreaterThanOrEqual(100_000);
    expect(start).toBeLessThanOrEqual(1_000_000);
    // D10: an unverified user cannot receive money; this one can.
    const body = { toEmail: 'receiver@example.com', amountAgorot: 1050 };
    expect((await send(app, access, body)).status).toBe(201);
    const after = await store.getAccount('receiver@example.com');
    expect(after?.balanceAgorot).toBe(start + 1050);
    expect((await account(app, access)).transactions).toHaveLength(1);
  });

  it('a second run keeps the existing account unchanged', async () => {
    const { store } = await loggedIn();
    await addReceiver(store, 'receiver@example.com');
    const first = await store.getAccount('receiver@example.com');
    expect(await addReceiver(store, 'receiver@example.com')).toBe('exists');
    expect(await store.getAccount('receiver@example.com')).toEqual(first);
  });

  it('a malformed email stops it before any write', async () => {
    const { store } = await loggedIn();
    // `rejects.toThrow()` = the Promise fails.
    await expect(addReceiver(store, 'not-an-email')).rejects.toThrow();
    expect(await store.getAccount('not-an-email')).toBeUndefined();
  });
});
