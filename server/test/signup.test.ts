// POST /api/auth/signup (operationId signUp), written from docs/openapi.yaml
// and the decisions D4, D9, D10, D29, D51, D52, D61, D62, D67, D81, D89, D90,
// D92, D93, before the code exists (D41).
//
// 409 EMAIL_TAKEN is tested here since the verify task (D92): sign up, verify,
// sign up again (a verified account needs POST /auth/verify).

import request = require('supertest');
import { describe, it, expect } from '@jest/globals';
import {
  buildApp,
  createHoldingStore,
  postSignUp,
  postSignUpRaw,
  postVerify,
  validBody,
  verifiedApp,
  verifyBody,
  SIGNUP_PATH,
} from './helpers';

const MINUTE = 60_000;
const ERROR_BODY_KEYS = ['code', 'message', 'details'];
const CANARY_PASSWORD = 'Canary-Pass-Word-9137';

interface ErrorDetail {
  field: string;
  message: string;
}

/** The `Error` schema (D9, D29): `code` and `message`; `details` only with VALIDATION_FAILED. */
function expectError(res: request.Response, status: number, code: string): void {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/application\/json/);
  const body = res.body as Record<string, unknown>;
  expect(body.code).toBe(code);
  expect(typeof body.message).toBe('string');
  for (const key of Object.keys(body)) {
    expect(ERROR_BODY_KEYS).toContain(key);
  }
  if (code === 'VALIDATION_FAILED') {
    expect(Array.isArray(body.details)).toBe(true);
    for (const item of body.details as ErrorDetail[]) {
      expect(typeof item.field).toBe('string');
      expect(typeof item.message).toBe('string');
    }
  } else {
    expect(body).not.toHaveProperty('details');
  }
}

function detailFields(res: request.Response): string[] {
  return (res.body.details as ErrorDetail[]).map((d) => d.field).sort();
}

function expectEmailOnly(res: request.Response, status: number, email: string): void {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/application\/json/);
  expect(res.body).toEqual({ email });
}

function expectRetryAfter(res: request.Response): void {
  const header = res.headers['retry-after'];
  expect(typeof header).toBe('string');
  expect(header).toMatch(/^\d+$/);
  const seconds = Number(header);
  expect(Number.isInteger(seconds)).toBe(true);
  expect(seconds).toBeGreaterThanOrEqual(1);
  expect(seconds).toBeLessThanOrEqual(60);
}

/** A valid, all-lowercase email of exactly `length` characters (local part 64, labels at most 63). */
function emailOfLength(length: number): string {
  const local = 'a'.repeat(64);
  const lastLabel = length - 65 - (63 + 1 + 63 + 1 + '.com'.length);
  return `${local}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(lastLabel)}.com`;
}

describe('POST /api/auth/signup', () => {
  describe('201 Created: a new email', () => {
    it('answers 201 with the EmailOnly body', async () => {
      const { app } = buildApp();
      const res = await postSignUp(app, validBody);
      expectEmailOnly(res, 201, 'dana@example.com');
    });

    it('sends exactly one passcode mail to that email, a 6-digit code', async () => {
      const { app, mailer } = buildApp();
      await postSignUp(app, validBody);
      expect(mailer.sent).toHaveLength(1);
      expect(mailer.sent[0].to).toBe('dana@example.com');
      expect(mailer.sent[0].code).toMatch(/^[0-9]{6}$/);
    });

    it('sends a 6-digit code every time (25 different sign-ups)', async () => {
      const { app, mailer } = buildApp();
      for (let i = 0; i < 25; i += 1) {
        const res = await postSignUp(app, { ...validBody, email: `user${i}@example.com` });
        expect(res.status).toBe(201);
      }
      expect(mailer.sent).toHaveLength(25);
      for (const mail of mailer.sent) {
        expect(mail.code).toMatch(/^[0-9]{6}$/);
      }
    });

    it('trims and lowercases the email, in the body and in the mail address (D62)', async () => {
      const { app, mailer } = buildApp();
      const res = await postSignUp(app, { ...validBody, email: '  Dana@Example.COM \t' });
      expectEmailOnly(res, 201, 'dana@example.com');
      expect(mailer.sent).toHaveLength(1);
      expect(mailer.sent[0].to).toBe('dana@example.com');
    });

    it('sets no cookie: an unverified sign-up is not a login (D10, row 2b)', async () => {
      const { app } = buildApp();
      const res = await postSignUp(app, validBody);
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('a different email within 60 s is a new sign-up, not a repeat', async () => {
      const { app, mailer } = buildApp();
      expect((await postSignUp(app, validBody)).status).toBe(201);
      const res = await postSignUp(app, { ...validBody, email: 'noa@example.com' });
      expectEmailOnly(res, 201, 'noa@example.com');
      expect(mailer.sent.map((m) => m.to)).toEqual(['dana@example.com', 'noa@example.com']);
    });
  });

  describe('200 OK: a repeat sign-up of an unverified email (D10, D61)', () => {
    it('answers 200 with the EmailOnly body and a new passcode mail once 60 s have passed', async () => {
      const { app, mailer, clock } = buildApp();
      expect((await postSignUp(app, validBody)).status).toBe(201);
      clock.advance(60 * 1000);
      const res = await postSignUp(app, validBody);
      expectEmailOnly(res, 200, 'dana@example.com');
      expect(mailer.sent).toHaveLength(2);
      expect(mailer.sent[1].to).toBe('dana@example.com');
      expect(mailer.sent[1].code).toMatch(/^[0-9]{6}$/);
    });

    it('is still 200 long after the first passcode expired (10 minutes)', async () => {
      const { app, mailer, clock } = buildApp();
      await postSignUp(app, validBody);
      clock.advance(10 * MINUTE);
      const res = await postSignUp(app, validBody);
      expectEmailOnly(res, 200, 'dana@example.com');
      expect(mailer.sent).toHaveLength(2);
    });

    it('treats the same email in another case or with spaces as the same account (D62)', async () => {
      const { app, mailer, clock } = buildApp();
      expect((await postSignUp(app, validBody)).status).toBe(201);
      clock.advance(60 * 1000);
      const res = await postSignUp(app, { ...validBody, email: '  DANA@example.com ' });
      expectEmailOnly(res, 200, 'dana@example.com');
      expect(mailer.sent).toHaveLength(2);
      expect(mailer.sent[1].to).toBe('dana@example.com');
    });

    it('accepts another password and phone for the same unverified email (D61)', async () => {
      const { app, mailer, clock } = buildApp();
      await postSignUp(app, validBody);
      clock.advance(60 * 1000);
      const res = await postSignUp(app, {
        email: validBody.email,
        password: 'another long password 1',
        phone: '+14155550123',
      });
      expectEmailOnly(res, 200, 'dana@example.com');
      expect(mailer.sent).toHaveLength(2);
    });

    it('sets no cookie', async () => {
      const { app, clock } = buildApp();
      await postSignUp(app, validBody);
      clock.advance(60 * 1000);
      const res = await postSignUp(app, validBody);
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('a 200 starts a new 60 s window: 59.999 s later is refused, 60 s later is allowed', async () => {
      const { app, mailer, clock } = buildApp();
      await postSignUp(app, validBody); // 201 at t0
      clock.advance(60 * 1000);
      expect((await postSignUp(app, validBody)).status).toBe(200); // 200 at t0+60 s
      clock.advance(60 * 1000 - 1);
      const tooSoon = await postSignUp(app, validBody);
      expectError(tooSoon, 429, 'RESEND_TOO_SOON');
      expect(mailer.sent).toHaveLength(2);
      clock.advance(1);
      const allowed = await postSignUp(app, validBody);
      expectEmailOnly(allowed, 200, 'dana@example.com');
      expect(mailer.sent).toHaveLength(3);
    });
  });

  describe('429 RESEND_TOO_SOON: a repeat within 60 s (D10)', () => {
    it('answers 429 RESEND_TOO_SOON in the Error shape, with no details', async () => {
      const { app } = buildApp();
      await postSignUp(app, validBody);
      const res = await postSignUp(app, validBody);
      expectError(res, 429, 'RESEND_TOO_SOON');
    });

    it('sends a Retry-After header: an integer of at least 1', async () => {
      const { app, clock } = buildApp();
      await postSignUp(app, validBody);
      clock.advance(20 * 1000);
      const res = await postSignUp(app, validBody);
      expectError(res, 429, 'RESEND_TOO_SOON');
      expectRetryAfter(res);
    });

    it('edge: 59.999 s after the first sign-up is refused, with Retry-After of at least 1', async () => {
      const { app, clock } = buildApp();
      await postSignUp(app, validBody);
      clock.advance(60 * 1000 - 1);
      const res = await postSignUp(app, validBody);
      expectError(res, 429, 'RESEND_TOO_SOON');
      expectRetryAfter(res);
    });

    it('edge: exactly 60 s after the first sign-up is allowed (200)', async () => {
      const { app, clock } = buildApp();
      await postSignUp(app, validBody);
      clock.advance(60 * 1000);
      expect((await postSignUp(app, validBody)).status).toBe(200);
    });

    it('sends no mail on a 429', async () => {
      const { app, mailer, clock } = buildApp();
      await postSignUp(app, validBody);
      expect(mailer.sent).toHaveLength(1);
      await postSignUp(app, validBody);
      clock.advance(59 * 1000);
      await postSignUp(app, validBody);
      expect(mailer.sent).toHaveLength(1);
      expect(mailer.calls).toBe(1);
    });

    it('a refused repeat does not restart the window', async () => {
      const { app, clock } = buildApp();
      await postSignUp(app, validBody); // t0
      clock.advance(40 * 1000);
      expect((await postSignUp(app, validBody)).status).toBe(429); // t0+40 s
      clock.advance(20 * 1000); // t0+60 s
      expect((await postSignUp(app, validBody)).status).toBe(200);
    });

    it('counts the same email written in another case or with spaces (D62)', async () => {
      const { app, mailer } = buildApp();
      await postSignUp(app, validBody);
      const res = await postSignUp(app, { ...validBody, email: ' Dana@EXAMPLE.com ' });
      expectError(res, 429, 'RESEND_TOO_SOON');
      expect(mailer.sent).toHaveLength(1);
    });

    it('a repeat with another password and phone is refused too, and sends no mail', async () => {
      const { app, mailer } = buildApp();
      await postSignUp(app, validBody);
      const res = await postSignUp(app, {
        email: validBody.email,
        password: 'another long password 1',
        phone: '+14155550123',
      });
      expectError(res, 429, 'RESEND_TOO_SOON');
      expect(mailer.sent).toHaveLength(1);
    });

    it('an invalid body is 400, not 429, even inside the 60 s window', async () => {
      const { app } = buildApp();
      await postSignUp(app, validBody);
      const res = await postSignUp(app, { ...validBody, phone: '0501234567' });
      expectError(res, 400, 'VALIDATION_FAILED');
    });

    it('two sign-ups of one email sent at the same time: one passes, one is 429, one mail (D93)', async () => {
      const { app, mailer } = buildApp();
      const [a, b] = await Promise.all([postSignUp(app, validBody), postSignUp(app, validBody)]);
      expect([a.status, b.status].sort()).toEqual([201, 429]);
      const refused = a.status === 429 ? a : b;
      expectError(refused, 429, 'RESEND_TOO_SOON');
      expect(mailer.sent).toHaveLength(1);
    });

    it('a second sign-up while the first mail is still being sent is 429 (saved before the send, D93)', async () => {
      const { app, mailer } = buildApp();
      const release = mailer.holdNextSend();
      const started = mailer.nextSendStarted();
      const first = postSignUp(app, validBody).then((res) => res);
      await started;

      const second = await postSignUp(app, validBody);
      expectError(second, 429, 'RESEND_TOO_SOON');

      release();
      const firstRes = await first;
      expectEmailOnly(firstRes, 201, 'dana@example.com');
      expect(mailer.sent).toHaveLength(1);
    });

    it('race: A mid-send, +61 s, B held at its store write, A fails (500), D gets 201, B released: B is 429 and only D mails (D93, D61)', async () => {
      const holding = createHoldingStore();
      const { app, mailer, clock } = buildApp({ store: holding.store });

      // a) hold A's send, and fail it when told
      const failA = mailer.holdNextSendThenFail(new Error('A: send failed'));

      // b) A: sign-up, not awaited; wait until A's send is in flight
      const aSendStarted = mailer.nextSendStarted();
      const a = postSignUp(app, validBody).then((res) => res);
      await aSendStarted;

      // c) 61 s pass
      clock.advance(61 * 1000);

      // d) B: sign-up, not awaited; wait until B's store write is held
      const swap = holding.holdNextSwap();
      const b = postSignUp(app, validBody).then((res) => res);
      await swap.held;

      // e) A's send fails: A answers 500 (its sign-up is rolled back)
      failA();
      const aRes = await a;
      expectError(aRes, 500, 'INTERNAL_ERROR');

      // f) D: sign-up: 201, one mail
      const dRes = await postSignUp(app, validBody);
      expectEmailOnly(dRes, 201, 'dana@example.com');
      expect(mailer.sent).toHaveLength(1);
      expect(mailer.sent.map((m) => m.to)).toEqual(['dana@example.com']);

      // g) B's write is released: D's mail went out at this same instant, so B is 429
      swap.release();
      const bRes = await b;
      expectError(bRes, 429, 'RESEND_TOO_SOON');
      expectRetryAfter(bRes);
      // no mail beyond D's after step c: A's failed attempt and D's are the only sends
      expect(mailer.sent).toHaveLength(1);
      expect(mailer.calls).toBe(2);
    });
  });

  describe('400 VALIDATION_FAILED (D29, D51, D52, D62)', () => {
    /** One bad request: 400, `details` naming exactly `fields`, no mail, nothing stored. */
    async function expectRefused(body: unknown, fields: string[]): Promise<void> {
      const { app, mailer } = buildApp();
      const res = await postSignUp(app, body);
      expectError(res, 400, 'VALIDATION_FAILED');
      expect(detailFields(res)).toEqual([...fields].sort());
      expect(mailer.calls).toBe(0);
      expect(mailer.sent).toHaveLength(0);
      // Nothing was created: when the email was good, the same email still signs up as new
      // (201, not 200 or 429).
      if (!fields.includes('email')) {
        const retry = await postSignUp(app, validBody);
        expect(retry.status).toBe(201);
      }
    }

    describe('missing fields', () => {
      for (const field of ['email', 'password', 'phone'] as const) {
        it(`${field} missing: details names ${field}`, async () => {
          const body: Record<string, string> = { ...validBody };
          delete body[field];
          await expectRefused(body, [field]);
        });
      }

      it('an empty object: details names email, password and phone, one entry each', async () => {
        await expectRefused({}, ['email', 'password', 'phone']);
      });

      it('all three bad at once: one entry per bad field', async () => {
        await expectRefused({ email: 'nope', password: 'short', phone: '123' }, [
          'email',
          'password',
          'phone',
        ]);
      });

      it('only the bad fields are named: a bad phone alone names only phone', async () => {
        await expectRefused({ ...validBody, phone: 'nope' }, ['phone']);
      });
    });

    describe('wrong types', () => {
      const cases: Array<[string, Record<string, unknown>, string]> = [
        ['email is a number', { ...validBody, email: 12345 }, 'email'],
        ['email is null', { ...validBody, email: null }, 'email'],
        ['password is a number', { ...validBody, password: 123456789012345678 }, 'password'],
        ['password is null', { ...validBody, password: null }, 'password'],
        ['phone is a number', { ...validBody, phone: 972501234567 }, 'phone'],
        ['phone is null', { ...validBody, phone: null }, 'phone'],
      ];
      for (const [name, body, field] of cases) {
        it(`${name}: details names ${field}`, async () => {
          await expectRefused(body, [field]);
        });
      }
    });

    describe('email', () => {
      const bad = ['not-an-email', 'dana@', '@example.com', 'dana@@example.com', 'dana @example.com', '', '   '];
      for (const email of bad) {
        it(`refuses ${JSON.stringify(email)}`, async () => {
          await expectRefused({ ...validBody, email }, ['email']);
        });
      }

      it('edge: an email of 254 characters is accepted (and lowercased)', async () => {
        const email = emailOfLength(254);
        expect(email).toHaveLength(254);
        const { app, mailer } = buildApp();
        const res = await postSignUp(app, { ...validBody, email });
        expectEmailOnly(res, 201, email);
        expect(mailer.sent.map((m) => m.to)).toEqual([email]);
      });

      it('edge: an email of 255 characters is refused', async () => {
        const email = emailOfLength(255);
        expect(email).toHaveLength(255);
        await expectRefused({ ...validBody, email }, ['email']);
      });

      it('refuses an address with the Kelvin sign U+212A as sent: it is not a valid email (lowercasing it first would make it valid)', async () => {
        const email = 'Kevin@example.com';
        expect(email).not.toBe('Kevin@example.com');
        await expectRefused({ ...validBody, email }, ['email']);
      });

      it('an email far over 254 characters is refused', async () => {
        await expectRefused({ ...validBody, email: `${'a'.repeat(300)}@example.com` }, ['email']);
      });
    });

    describe('password (D52: 15-64 characters, no character-type rules)', () => {
      it('edge: 14 characters is refused', async () => {
        await expectRefused({ ...validBody, password: 'x'.repeat(14) }, ['password']);
      });

      it('edge: 15 characters is accepted', async () => {
        const { app, mailer } = buildApp();
        const res = await postSignUp(app, { ...validBody, password: 'x'.repeat(15) });
        expectEmailOnly(res, 201, 'dana@example.com');
        expect(mailer.sent).toHaveLength(1);
      });

      it('edge: 64 characters is accepted', async () => {
        const { app, mailer } = buildApp();
        const res = await postSignUp(app, { ...validBody, password: 'x'.repeat(64) });
        expectEmailOnly(res, 201, 'dana@example.com');
        expect(mailer.sent).toHaveLength(1);
      });

      it('edge: 65 characters is refused', async () => {
        await expectRefused({ ...validBody, password: 'x'.repeat(65) }, ['password']);
      });

      it('an empty password is refused', async () => {
        await expectRefused({ ...validBody, password: '' }, ['password']);
      });

      it('has no character-type rules: 15 digits alone are accepted', async () => {
        const { app } = buildApp();
        const res = await postSignUp(app, { ...validBody, password: '1'.repeat(15) });
        expect(res.status).toBe(201);
      });

      it('has no character-type rules: a 15-letter lowercase password is accepted', async () => {
        const { app } = buildApp();
        const res = await postSignUp(app, { ...validBody, password: 'abcdefghijklmno' });
        expect(res.status).toBe(201);
      });
    });

    describe('phone (D51: E.164, a "+", then 8 to 15 digits, the first not 0)', () => {
      const bad: Array<[string, string]> = [
        ['no plus sign', '972501234567'],
        ['local format', '0501234567'],
        ['a leading zero after the plus', '+0501234567'],
        ['letters', '+97250123456a'],
        ['spaces', '+972 50 123 4567'],
        ['dashes', '+972-50-123-4567'],
        ['empty', ''],
        ['just a plus', '+'],
        ['7 digits (one too short)', '+1234567'],
        ['16 digits (one too long)', '+1234567890123456'],
      ];
      for (const [name, phone] of bad) {
        it(`refuses ${name}: ${JSON.stringify(phone)}`, async () => {
          await expectRefused({ ...validBody, phone }, ['phone']);
        });
      }

      const good: Array<[string, string]> = [
        ['an Israeli mobile number', '+972501234567'],
        ['edge: 8 digits', '+12345678'],
        ['edge: 15 digits', '+123456789012345'],
      ];
      for (const [name, phone] of good) {
        it(`accepts ${name}: ${phone}`, async () => {
          const { app } = buildApp();
          const res = await postSignUp(app, { ...validBody, phone });
          expect(res.status).toBe(201);
        });
      }
    });

    describe('a body that is not valid', () => {
      it('invalid JSON: 400 VALIDATION_FAILED, no mail', async () => {
        const { app, mailer } = buildApp();
        const res = await postSignUpRaw(app, '{"email": "dana@example.com", "password": ');
        expectError(res, 400, 'VALIDATION_FAILED');
        expect(mailer.calls).toBe(0);
      });

      it('invalid JSON shows no stack trace or parser internals', async () => {
        const { app } = buildApp();
        const res = await postSignUpRaw(app, '{not json');
        expectError(res, 400, 'VALIDATION_FAILED');
        const text = JSON.stringify(res.body);
        expect(text).not.toMatch(/node_modules/);
        expect(text).not.toMatch(/\n\s+at\s/);
        expect(text).not.toMatch(/"stack"/);
      });

      for (const [name, raw] of [
        ['an empty array', '[]'],
        ['a JSON string', '"dana@example.com"'],
        ['null', 'null'],
        ['a number', '42'],
      ] as const) {
        it(`${name} instead of an object: 400 VALIDATION_FAILED, no mail`, async () => {
          const { app, mailer } = buildApp();
          const res = await postSignUpRaw(app, raw);
          expectError(res, 400, 'VALIDATION_FAILED');
          expect(mailer.calls).toBe(0);
        });
      }

      it('no body at all (the body is required): 400 VALIDATION_FAILED, no mail', async () => {
        const { app, mailer } = buildApp();
        const res = await request(app).post(SIGNUP_PATH);
        expectError(res, 400, 'VALIDATION_FAILED');
        expect(mailer.calls).toBe(0);
      });

      it('the server still works after a bad body: a valid sign-up is 201', async () => {
        const { app } = buildApp();
        expect((await postSignUpRaw(app, '{broken')).status).toBe(400);
        expect((await postSignUp(app, validBody)).status).toBe(201);
      });
    });
  });

  describe('500 INTERNAL_ERROR: the mail cannot be sent (D93)', () => {
    const SECRET_MESSAGE = 'SMTP-connect-ECONNREFUSED-internal-host-10.0.0.42';

    it('answers 500 in the Error shape with code INTERNAL_ERROR and no details', async () => {
      const { app, mailer } = buildApp();
      mailer.failNextSend(new Error(SECRET_MESSAGE));
      const res = await postSignUp(app, validBody);
      expectError(res, 500, 'INTERNAL_ERROR');
    });

    it('shows no stack trace and no internal message', async () => {
      const { app, mailer } = buildApp();
      mailer.failNextSend(new Error(SECRET_MESSAGE));
      const res = await postSignUp(app, validBody);
      expect(res.status).toBe(500);
      const text = res.text;
      expect(text).not.toContain(SECRET_MESSAGE);
      expect(text).not.toContain('ECONNREFUSED');
      expect(text).not.toContain('10.0.0.42');
      expect(text).not.toMatch(/"stack"/);
      expect(text).not.toMatch(/\n\s+at\s/);
      expect(text).not.toMatch(/node_modules/);
      expect(text).not.toMatch(/\.[cm]?[jt]s:\d+/);
      expect(Object.keys(res.body as object).sort()).toEqual(['code', 'message']);
    });

    it('the failed sign-up is rolled back: an immediate retry is 201, not 429 or 200', async () => {
      const { app, mailer } = buildApp();
      mailer.failNextSend();
      expect((await postSignUp(app, validBody)).status).toBe(500);
      const retry = await postSignUp(app, validBody);
      expectEmailOnly(retry, 201, 'dana@example.com');
      expect(mailer.sent).toHaveLength(1);
      expect(mailer.sent[0].to).toBe('dana@example.com');
      expect(mailer.sent[0].code).toMatch(/^[0-9]{6}$/);
    });

    it('a failed repeat of an unverified email gives 500, and an immediate retry works (200, not 429)', async () => {
      const { app, mailer, clock } = buildApp();
      expect((await postSignUp(app, validBody)).status).toBe(201);
      clock.advance(60 * 1000);
      mailer.failNextSend(new Error(SECRET_MESSAGE));
      const failed = await postSignUp(app, validBody);
      expectError(failed, 500, 'INTERNAL_ERROR');
      expect(failed.text).not.toContain(SECRET_MESSAGE);

      // The earlier pending sign-up is restored, so the retry is a repeat of it: 200.
      const retry = await postSignUp(app, validBody);
      expectEmailOnly(retry, 200, 'dana@example.com');
      expect(mailer.sent).toHaveLength(2);
    });

    it('a failed send does not block other emails', async () => {
      const { app, mailer } = buildApp();
      mailer.failNextSend();
      expect((await postSignUp(app, validBody)).status).toBe(500);
      const res = await postSignUp(app, { ...validBody, email: 'noa@example.com' });
      expectEmailOnly(res, 201, 'noa@example.com');
    });

    it('sets no cookie on a 500', async () => {
      const { app, mailer } = buildApp();
      mailer.failNextSend();
      const res = await postSignUp(app, validBody);
      expect(res.headers['set-cookie']).toBeUndefined();
    });
  });

  describe('409 EMAIL_TAKEN: a verified account has this email (D92)', () => {
    // D92: sign up, verify, sign up again.
    it('answers 409 EMAIL_TAKEN in the Error shape (no details), sends no mail, sets no cookie', async () => {
      const { app, mailer } = await verifiedApp();
      const res = await postSignUp(app, validBody);
      expectError(res, 409, 'EMAIL_TAKEN');
      expect(mailer.sent).toHaveLength(1);
      expect(mailer.calls).toBe(1);
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('is 409, not 429, within 60 s of the last send (a verified account is checked first)', async () => {
      const { app } = await verifiedApp();
      expectError(await postSignUp(app, validBody), 409, 'EMAIL_TAKEN');
    });

    it('is still 409 long after (10 minutes), every time', async () => {
      const { app, mailer, clock } = await verifiedApp();
      clock.advance(10 * MINUTE);
      expectError(await postSignUp(app, validBody), 409, 'EMAIL_TAKEN');
      expectError(await postSignUp(app, validBody), 409, 'EMAIL_TAKEN');
      expect(mailer.sent).toHaveLength(1);
    });

    it('is 409 with another password and phone, and does not change the account', async () => {
      const { app, mailer, code } = await verifiedApp();
      const res = await postSignUp(app, {
        email: validBody.email,
        password: 'another long password 1',
        phone: '+14155550123',
      });
      expectError(res, 409, 'EMAIL_TAKEN');
      expect(mailer.sent).toHaveLength(1);
      // the old code is not revived by a refused sign-up
      expectError(await postVerify(app, verifyBody(code)), 401, 'INVALID_PASSCODE');
    });

    it('treats the same email in another case or with spaces as the same account (D62)', async () => {
      const { app, mailer } = await verifiedApp();
      const res = await postSignUp(app, { ...validBody, email: '  DANA@Example.com ' });
      expectError(res, 409, 'EMAIL_TAKEN');
      expect(mailer.sent).toHaveLength(1);
    });

    it('does not block another email: a new sign-up is 201', async () => {
      const { app, mailer } = await verifiedApp();
      const res = await postSignUp(app, { ...validBody, email: 'noa@example.com' });
      expectEmailOnly(res, 201, 'noa@example.com');
      expect(mailer.sent).toHaveLength(2);
    });

    it('an invalid body for a verified email is 400, not 409', async () => {
      const { app } = await verifiedApp();
      expectError(await postSignUp(app, { ...validBody, phone: '0501234567' }), 400, 'VALIDATION_FAILED');
    });

    it('an unverified account is not taken: the same email signed up twice is 200, not 409', async () => {
      const { app, clock } = buildApp();
      expect((await postSignUp(app, validBody)).status).toBe(201);
      clock.advance(60 * 1000);
      expect((await postSignUp(app, validBody)).status).toBe(200);
    });
  });

  describe('what no response may show', () => {
    /** One app, and one response of each kind: 201, 429, 200, 400 (bad phone), 400 (short password), 500. */
    async function allKindsOfResponse(extraHeaders: Record<string, string> = {}) {
      const { app, mailer, clock } = buildApp();
      const body = { ...validBody, password: CANARY_PASSWORD };
      const created = await postSignUp(app, body, extraHeaders);
      const tooSoon = await postSignUp(app, body, extraHeaders);
      clock.advance(60 * 1000);
      const resent = await postSignUp(app, body, extraHeaders);
      const badPhone = await postSignUp(app, { ...body, phone: 'nope' }, extraHeaders);
      const shortPassword = await postSignUp(
        app,
        { ...body, password: 'LeakCanary!'.padEnd(14, '7') },
        extraHeaders,
      );
      mailer.failNextSend(new Error('internal failure'));
      const failed = await postSignUp(app, { ...body, email: 'noa@example.com' }, extraHeaders);
      return { created, tooSoon, resent, badPhone, shortPassword, failed };
    }

    it('answers each kind with the expected status', async () => {
      const r = await allKindsOfResponse();
      expect([
        r.created.status,
        r.tooSoon.status,
        r.resent.status,
        r.badPhone.status,
        r.shortPassword.status,
        r.failed.status,
      ]).toEqual([201, 429, 200, 400, 400, 500]);
    });

    it('never shows the password in any response body', async () => {
      const r = await allKindsOfResponse();
      for (const res of Object.values(r)) {
        expect(res.text).not.toContain(CANARY_PASSWORD);
        expect(res.text).not.toContain('LeakCanary!');
        expect(res.text.toLowerCase()).not.toContain('"password":');
      }
    });

    it('sends no Access-Control-Allow-Origin header, with or without an Origin header (D5: one site)', async () => {
      const headerSets: Array<Record<string, string>> = [{}, { Origin: 'https://evil.example' }];
      for (const headers of headerSets) {
        const r = await allKindsOfResponse(headers);
        for (const res of Object.values(r)) {
          expect(res.headers['access-control-allow-origin']).toBeUndefined();
        }
      }
    });

    it('sends no CORS header on a preflight request either', async () => {
      const { app } = buildApp();
      const res = await request(app)
        .options(SIGNUP_PATH)
        .set('Origin', 'https://evil.example')
        .set('Access-Control-Request-Method', 'POST');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('sends `details` only with VALIDATION_FAILED', async () => {
      const r = await allKindsOfResponse();
      expect(r.badPhone.body).toHaveProperty('details');
      expect(r.shortPassword.body).toHaveProperty('details');
      expect(r.tooSoon.body).not.toHaveProperty('details');
      expect(r.failed.body).not.toHaveProperty('details');
    });

    it('gives every error body `code` and `message`', async () => {
      const r = await allKindsOfResponse();
      expectError(r.tooSoon, 429, 'RESEND_TOO_SOON');
      expectError(r.badPhone, 400, 'VALIDATION_FAILED');
      expectError(r.shortPassword, 400, 'VALIDATION_FAILED');
      expectError(r.failed, 500, 'INTERNAL_ERROR');
    });

    it('sets no cookie on any sign-up response', async () => {
      const r = await allKindsOfResponse();
      for (const res of Object.values(r)) {
        expect(res.headers['set-cookie']).toBeUndefined();
      }
    });
  });
});
