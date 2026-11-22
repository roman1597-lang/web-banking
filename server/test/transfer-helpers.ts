// Shared setup for the transfer tests (POST /api/transfers): two verified
// users, and short helpers to send a transfer and read an account. Split out
// of transfers.test.ts to keep it under D99's 150 code lines.
import request = require('supertest');
import { expect } from '@jest/globals';
// `Express` = the app type, used only for annotations.
import type { Express } from 'express';
import { postSignUp, postVerify, validBody } from './helpers';
import { cookieValue, loggedIn } from './session';

// The receiver's email for these tests.
export const receiver = 'noa@example.com';

/** Signs up and verifies `email` in `app`; returns its access cookie. */
// `mailer` is typed by its shape: it only needs a `sent` list.
// `{ to: string; code: string }[]` = an array of such objects.
export async function addVerified(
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
// `key?` = an optional Idempotency-Key header (D64).
export const send = (app: Express, access: string, body: object, key?: string) => {
  const req = request(app)
    .post('/api/transfers')
    .set('Cookie', `access_token=${access}`);
  return (key === undefined ? req : req.set('Idempotency-Key', key)).send(body);
};
// `account` reads GET /api/account and returns the JSON body. `async` +
// `(...)` on the next line wraps the call in parentheses before `.body`.
export const account = async (app: Express, access: string) =>
  (
    await request(app)
      .get('/api/account')
      .set('Cookie', `access_token=${access}`)
  ).body;

// Builds the setup used by most tests: the sender logged in, a receiver
// verified. Returns the app, the sender's access, the receiver's access and
// the sender's starting balance.
export async function twoUsers() {
  const built = await loggedIn();
  const receiverAccess = await addVerified(built.app, built.mailer, receiver);
  return {
    ...built,
    receiverAccess,
    // `as number` = the balance field is untyped JSON, so we state its type.
    balance: (await account(built.app, built.access)).balanceAgorot as number,
  };
}
