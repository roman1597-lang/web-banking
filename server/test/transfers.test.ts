// POST /api/transfers (spec `createTransfer`, rows 5a-5c; D4, D10, D64): one
// success, then each rule. 401 is left to account.test.ts (same middleware).
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import { detailFields, expectError, postSignUp, validBody } from './helpers';
import { account, receiver, send, twoUsers } from './transfer-helpers';

describe('POST /api/transfers', () => {
  it(
    '201 with the sender view (-1050), the receiver sees +1050; ' +
      'a repeated Idempotency-Key returns the first transfer (D64)',
    async () => {
      const { app, access, receiverAccess, balance } = await twoUsers();
      // The receiver's balance before the transfer.
      const before = (await account(app, receiverAccess))
        .balanceAgorot as number;
      const res = await send(app, access, {
        toEmail: receiver,
        amountAgorot: 1050,
      });
      expect(res.status).toBe(201);
      // `expect.any(String)` = any text (the id and the time vary each run).
      expect(res.body).toEqual({
        id: expect.any(String),
        amountAgorot: -1050,
        counterpartyEmail: receiver,
        createdAt: expect.any(String),
      });
      // Read both accounts again and compare with the starting balances.
      const mine = await account(app, access);
      const theirs = await account(app, receiverAccess);
      expect(mine.balanceAgorot).toBe(balance - 1050);
      expect(theirs.balanceAgorot).toBe(before + 1050);
      // The newest transaction in each history matches the transfer.
      expect(mine.transactions[0]).toEqual(res.body);
      // `toMatchObject` = the listed fields must match; others may exist too.
      expect(theirs.transactions[0]).toMatchObject({
        id: res.body.id,
        amountAgorot: 1050,
        counterpartyEmail: validBody.email,
      });
      // D64: the same key again, or twice at the same moment, returns the
      // first transfer and moves the money once per key.
      const body = { toEmail: receiver, amountAgorot: 100 };
      const first = await send(app, access, body, 'key-1');
      expect(first.status).toBe(201);
      expect((await send(app, access, body, 'key-1')).body).toEqual(first.body);
      const both = await Promise.all([
        send(app, access, body, 'key-2'),
        send(app, access, body, 'key-2'),
      ]);
      expect(both.map((r) => r.status)).toEqual([201, 201]);
      expect(both[1]?.body).toEqual(both[0]?.body);
      // 1050 without a key, then 100 per key: 1250 in all.
      expect((await account(app, access)).balanceAgorot).toBe(balance - 1250);
    },
  );

  it(
    'two transfers of the whole balance at once: one ' +
      '201, one 422 INSUFFICIENT_FUNDS, balance 0',
    async () => {
      const { app, access, balance } = await twoUsers();
      // The body sends the sender's entire balance.
      const body = { toEmail: receiver, amountAgorot: balance };
      // `Promise.all` runs both requests at once and waits for both answers.
      const results = await Promise.all([
        send(app, access, body),
        send(app, access, body),
      ]);
      // The two statuses, sorted, must be exactly [201, 422].
      expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
      // `as request.Response` = the found reply, typed as a supertest response.
      expectError(
        results.find((r) => r.status === 422) as request.Response,
        422,
        'INSUFFICIENT_FUNDS',
      );
      // Only one transfer went through, so the balance is now 0.
      expect((await account(app, access)).balanceAgorot).toBe(0);
    },
  );

  it(
    '422 RECEIVER_NOT_FOUND (unknown or not verified yet); ' +
      '422 SELF_TRANSFER to your own email, in any letter case',
    async () => {
      const { app, access, balance } = await twoUsers();
      // Sign up a second email but do not verify it: it is "not verified yet".
      expect(
        (await postSignUp(app, { ...validBody, email: 'pending@example.com' }))
          .status,
      ).toBe(201);
      // Both receivers must be refused the same way.
      for (const toEmail of ['nobody@example.com', 'pending@example.com']) {
        expectError(
          await send(app, access, { toEmail, amountAgorot: 100 }),
          422,
          'RECEIVER_NOT_FOUND',
        );
      }
      // Emails are compared in lower case (D62), so upper case is still you.
      expectError(
        await send(app, access, {
          toEmail: validBody.email.toUpperCase(),
          amountAgorot: 100,
        }),
        422,
        'SELF_TRANSFER',
      );
      // Refused transfers move no money.
      expect((await account(app, access)).balanceAgorot).toBe(balance);
    },
  );

  it(
    '422 IDEMPOTENCY_KEY_REUSED: the same key with another amount (D64)',
    async () => {
      const { app, access, balance } = await twoUsers();
      const body = { toEmail: receiver, amountAgorot: 100 };
      expect((await send(app, access, body, 'key-1')).status).toBe(201);
      expectError(
        await send(app, access, { ...body, amountAgorot: 200 }, 'key-1'),
        422,
        'IDEMPOTENCY_KEY_REUSED',
      );
      // Only the first transfer moved money.
      expect((await account(app, access)).balanceAgorot).toBe(balance - 100);
    },
  );

  it(
    '400 VALIDATION_FAILED for a zero, negative, fractional, text or ' +
      'too-large amount; the spec maximum itself passes validation',
    async () => {
      const { app, access, balance } = await twoUsers();
      // The spec's maximum, 2^53 - 1 (D65), is valid input: it reaches the
      // balance check and fails there (422), not in validation (400).
      expectError(
        await send(app, access, {
          toEmail: receiver,
          amountAgorot: Number.MAX_SAFE_INTEGER,
        }),
        422,
        'INSUFFICIENT_FUNDS',
      );
      // Five bad amounts: zero, negative, fractional, text, and 2^53 (one
      // above the spec's maximum).
      for (const amountAgorot of [0, -100, 10.5, '100', 2 ** 53]) {
        expectError(
          await send(app, access, { toEmail: receiver, amountAgorot }),
          400,
          'VALIDATION_FAILED',
        );
      }
      // A key with a space, or longer than 255 characters (D64).
      for (const key of ['has space', 'k'.repeat(256)]) {
        const res = await send(
          app,
          access,
          { toEmail: receiver, amountAgorot: 100 },
          key,
        );
        expectError(res, 400, 'VALIDATION_FAILED');
        expect(detailFields(res)).toEqual(['Idempotency-Key']);
      }
      // Nothing changed.
      expect((await account(app, access)).balanceAgorot).toBe(balance);
    },
  );
});
