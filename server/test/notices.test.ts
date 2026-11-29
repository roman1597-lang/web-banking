// `transfer:received` (contract `docs/asyncapi.yaml`, D131): after a real
// transfer commits, each party's tabs get the transaction signed for them
// (D132). One success and four errors (D99): another account gets nothing
// (the marker test, the kickoff nudge D78), a replayed Idempotency-Key and
// a refused transfer send nothing, and a failed emit keeps the 201.

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { expectError, validBody } from './helpers';
import { closeAll, inbox, online, serve } from './socket-helpers';
import {
  account,
  addVerified,
  receiver,
  send,
  twoUsers,
} from './transfer-helpers';

afterEach(async () => {
  await closeAll();
  // Undo any `jest.spyOn` (the failed-emit test's notifier and log).
  jest.restoreAllMocks();
});

/** The sender (validBody) and `receiver` online, one tab each. */
async function bothOnline() {
  const s = await serve(await twoUsers());
  const sender = inbox(await online(s.url, s.access));
  const theirs = inbox(await online(s.url, s.receiverAccess));
  return { ...s, sender, theirs };
}

describe('transfer:received after POST /api/transfers (D131, D132)', () => {
  it('both parties get their signed view of the new transfer', async () => {
    const s = await bothOnline();
    const res = await send(s.app, s.access, {
      toEmail: receiver,
      amountAgorot: 1050,
    });
    expect(res.status).toBe(201);
    // The receiver: +1050 from the sender, the same id and time.
    expect(await s.theirs.next()).toEqual({
      ...res.body,
      amountAgorot: 1050,
      counterpartyEmail: validBody.email,
    });
    // The sender's tabs: exactly the 201 body, -1050 to the receiver.
    expect(await s.sender.next()).toEqual(res.body);
  });

  it("the marker test (D78): a third account gets no one else's", async () => {
    const s = await bothOnline();
    const third = 'omer@example.com';
    const thirdAccess = await addVerified(s.app, s.mailer, third);
    const omer = inbox(await online(s.url, thirdAccess));
    // To the receiver first, then the marker to the third account.
    const toReceiver = { toEmail: receiver, amountAgorot: 1200 };
    expect((await send(s.app, s.access, toReceiver)).status).toBe(201);
    const marker = await send(s.app, s.access, {
      toEmail: third,
      amountAgorot: 300,
    });
    // The third account's first event is the marker: had the 1200 reached
    // this connection, it would have come first (per-connection order).
    expect((await omer.next()).id).toBe(marker.body.id);
    expect(omer.got).toHaveLength(1);
    expect((await s.theirs.next()).amountAgorot).toBe(1200);
  });

  it('a replayed Idempotency-Key sends nothing (D64)', async () => {
    const s = await bothOnline();
    const body = { toEmail: receiver, amountAgorot: 1050 };
    const first = await send(s.app, s.access, body, 'key-1');
    const again = await send(s.app, s.access, body, 'key-1');
    expect(again.body).toEqual(first.body); // the replay's answer
    const marker = await send(s.app, s.access, { ...body, amountAgorot: 1 });
    // The receiver: the first transfer, then the marker; no copy between.
    expect((await s.theirs.next()).id).toBe(first.body.id);
    expect((await s.theirs.next()).id).toBe(marker.body.id);
    expect((await s.sender.next()).id).toBe(first.body.id);
    expect((await s.sender.next()).id).toBe(marker.body.id);
  });

  it('a refused transfer (rolled back) sends nothing', async () => {
    const s = await bothOnline();
    // 1 agorot more than the balance: the store's transaction refuses it.
    const over = { toEmail: receiver, amountAgorot: s.balance + 1 };
    expectError(await send(s.app, s.access, over), 422, 'INSUFFICIENT_FUNDS');
    const marker = await send(s.app, s.access, {
      toEmail: receiver,
      amountAgorot: 1,
    });
    // Both sides' first event is the marker.
    expect((await s.theirs.next()).id).toBe(marker.body.id);
    expect((await s.sender.next()).id).toBe(marker.body.id);
  });

  it('a failed emit keeps the 201 and the moved money', async () => {
    const { app, access, receiverAccess, balance, sockets } = await twoUsers();
    // The notifier throws, as a broken socket server would.
    jest
      .spyOn(sockets.notifier, 'transferReceived')
      .mockImplementation(() => {
        throw new Error('socket server down');
      });
    // `mockImplementation(() => {})` = record console.error, print nothing.
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const before = (await account(app, receiverAccess)).balanceAgorot;
    const body = { toEmail: receiver, amountAgorot: 500 };
    const res = await send(app, access, body);
    expect(res.status).toBe(201);
    expect((await account(app, access)).balanceAgorot).toBe(balance - 500);
    expect((await account(app, receiverAccess)).balanceAgorot).toBe(
      before + 500,
    );
    // Each party's push has its own try: both tried, each failure logged,
    // with no address in it (no email in a server log).
    expect(sockets.notifier.transferReceived).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain('@');
  });
});
