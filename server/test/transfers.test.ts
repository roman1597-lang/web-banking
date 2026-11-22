// POST /api/transfers (spec `createTransfer`, rows 5a-5c; D4, D10): one
// success, then each rule. 401 is left to account.test.ts (same middleware).
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
// `Express` = the app type, used only for annotations.
import type { Express } from 'express';
import { expectError, postSignUp, postVerify, validBody } from './helpers';
import { cookieValue, loggedIn } from './session';

// The receiver's email for these tests.
const receiver = 'noa@example.com';

/** Signs up and verifies `email` in `app`; returns its access cookie. */
// `mailer` is typed by its shape: it only needs a `sent` list.
// `{ to: string; code: string }[]` = an array of such objects.
async function addVerified(
  app: Express,
  mailer: { sent: { to: string; code: string }[] },
  email: string,
) {
  // Sign up with the same password and phone, but this email.
  // `{ ...validBody, email }` = copy the sample body and replace the email.
  expect((await postSignUp(app, { ...validBody, email })).status).toBe(201);
  // `.filter` keeps the mails sent to this address; `.at(-1)` = the last one
  // (the newest); `?.code` = its code, or undefined if none.
  const code = mailer.sent.filter((m) => m.to === email).at(-1)?.code ?? '';
  // Verify with that code.
  const res = await postVerify(app, {
    email,
    passcode: code,
    password: validBody.password,
  });
  expect(res.status).toBe(200);
  // Return this user's access cookie value.
  return cookieValue(res, 'access_token');
}

// Shorthand helpers. Each is an arrow function that builds a request.
// `send` posts a transfer with the given access cookie and body.
const send = (app: Express, access: string, body: object) =>
  request(app)
    .post('/api/transfers')
    .set('Cookie', `access_token=${access}`)
    .send(body);
// `account` reads GET /api/account and returns the JSON body. `async` +
// `(...)` on the next line wraps the call in parentheses before `.body`.
const account = async (app: Express, access: string) =>
  (
    await request(app)
      .get('/api/account')
      .set('Cookie', `access_token=${access}`)
  ).body;

// Builds the setup used by most tests: the sender logged in, a receiver
// verified. Returns the app, the sender's access, the receiver's access and
// the sender's starting balance.
async function twoUsers() {
  const built = await loggedIn();
  const receiverAccess = await addVerified(built.app, built.mailer, receiver);
  return {
    ...built,
    receiverAccess,
    // `as number` = the balance field is untyped JSON, so we state its type.
    balance: (await account(built.app, built.access)).balanceAgorot as number,
  };
}

describe('POST /api/transfers', () => {
  it(
    '201 with the sender view (-1050); the receiver ' +
      'sees +1050; balances move by exactly 1050',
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
    '422 RECEIVER_NOT_FOUND for an unknown email and ' +
      'for an account not verified yet',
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
      // Refused transfers move no money.
      expect((await account(app, access)).balanceAgorot).toBe(balance);
    },
  );

  it('422 SELF_TRANSFER to your own email, in any letter case', async () => {
    const { app, access } = await twoUsers();
    // `toUpperCase()` makes the email upper case; the server still refuses it
    // because emails are compared in lower case (D62).
    const res = await send(app, access, {
      toEmail: validBody.email.toUpperCase(),
      amountAgorot: 100,
    });
    expectError(res, 422, 'SELF_TRANSFER');
  });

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
      // Nothing changed.
      expect((await account(app, access)).balanceAgorot).toBe(balance);
    },
  );
});
