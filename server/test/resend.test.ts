// POST /api/auth/passcode/resend (operationId resendPasscode), written from
// docs/openapi.yaml, diagram 1 in docs/sequence-diagrams.md and the decisions
// D10, D61, D62, D67, D81, D93, before the code exists (D41).

import request = require('supertest');
import { describe, it, expect } from '@jest/globals';
import {
  RESEND_PATH,
  buildApp,
  detailFields,
  expectError,
  expectNoInternals,
  expectRetryAfter,
  postResend,
  postResendRaw,
  postSignUp,
  postVerify,
  resendForCode,
  resendForNewCode,
  signUpForCode,
  signedUpApp,
  validBody,
  verifiedApp,
  verifyBody,
  wrongCode,
} from './helpers';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const SECRET_MESSAGE = 'SMTP-connect-ECONNREFUSED-internal-host-10.0.0.42';

function expectNoContent(res: request.Response): void {
  expect(res.status).toBe(204);
  expect(res.text).toBe('');
  expect(res.headers['set-cookie']).toBeUndefined();
}

describe('POST /api/auth/passcode/resend', () => {
  describe('204 No Content: an unverified email, 60 s after the last send', () => {
    it('answers 204 with no body and no cookie, and sends one new mail to that email', async () => {
      const { app, mailer, clock } = await signedUpApp();
      clock.advance(60 * SECOND);
      const res = await postResend(app, { email: validBody.email });
      expectNoContent(res);
      expect(mailer.sent).toHaveLength(2);
      expect((mailer.sent[1] as { to: string }).to).toBe('dana@example.com');
      expect((mailer.sent[1] as { code: string }).code).toMatch(/^[0-9]{6}$/);
    });

    it('trims and lowercases the email (D62)', async () => {
      const { app, mailer, clock } = await signedUpApp();
      clock.advance(60 * SECOND);
      const res = await postResend(app, { email: '  DANA@Example.com \t' });
      expectNoContent(res);
      expect(mailer.sent).toHaveLength(2);
      expect((mailer.sent[1] as { to: string }).to).toBe('dana@example.com');
    });

    it('the earlier code no longer works', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      const newCode = await resendForNewCode(app, mailer, clock, code);
      expect(newCode).not.toBe(code);
      const res = await postVerify(app, verifyBody(code));
      expectError(res, 401, 'INVALID_PASSCODE');
    });

    it('the new code works with the password of the sign-up, and sets cookies', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      const newCode = await resendForNewCode(app, mailer, clock, code);
      const res = await postVerify(app, verifyBody(newCode));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ email: 'dana@example.com' });
      expect(res.headers['set-cookie']).toBeDefined();
    });

    it('the new code is tied to the latest sign-up password (a repeat sign-up, then a resend)', async () => {
      const built = buildApp();
      const codeA = await signUpForCode(built.app, built.mailer);
      built.clock.advance(60 * SECOND);
      const passwordB = 'another long password 1';
      await signUpForCode(built.app, built.mailer, { ...validBody, password: passwordB, phone: '+14155550123' });
      const newCode = await resendForNewCode(built.app, built.mailer, built.clock, codeA);
      expectError(await postVerify(built.app, verifyBody(newCode)), 401, 'INVALID_PASSCODE');
      const ok = await postVerify(built.app, verifyBody(newCode, { password: passwordB }));
      expect(ok.status).toBe(200);
    });

    it('the new code has 5 tries again', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      for (let i = 1; i <= 4; i += 1) {
        await postVerify(app, verifyBody(wrongCode(code, i)));
      }
      const newCode = await resendForNewCode(app, mailer, clock, code);
      for (let i = 1; i <= 5; i += 1) {
        expectError(await postVerify(app, verifyBody(wrongCode(newCode, i))), 401, 'INVALID_PASSCODE');
      }
      expectError(await postVerify(app, verifyBody(newCode)), 429, 'TOO_MANY_TRIES');
    });

    it('a resend after the first passcode expired sends a new code that works', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      clock.advance(10 * MINUTE);
      const newCode = await resendForNewCode(app, mailer, clock, code);
      expect((await postVerify(app, verifyBody(newCode))).status).toBe(200);
    });

    it('a resend after a used-up passcode (5 wrong tries) sends a new code that works', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      for (let i = 1; i <= 5; i += 1) {
        await postVerify(app, verifyBody(wrongCode(code, i)));
      }
      const newCode = await resendForNewCode(app, mailer, clock, code);
      expect((await postVerify(app, verifyBody(newCode))).status).toBe(200);
    });

    it('sends a 6-digit code every time (resend many times, a minute apart)', async () => {
      const { app, mailer, clock } = await signedUpApp();
      for (let i = 0; i < 10; i += 1) {
        clock.advance(60 * SECOND);
        expectNoContent(await postResend(app, { email: validBody.email }));
      }
      expect(mailer.sent).toHaveLength(11);
      for (const mail of mailer.sent) {
        expect(mail.code).toMatch(/^[0-9]{6}$/);
        expect(mail.to).toBe('dana@example.com');
      }
    });
  });

  describe('429 RESEND_TOO_SOON: within 60 s of the last send (D10)', () => {
    it('answers 429 RESEND_TOO_SOON in the Error shape with a Retry-After of at least 1', async () => {
      const { app, clock } = await signedUpApp();
      clock.advance(20 * SECOND);
      const res = await postResend(app, { email: validBody.email });
      expectError(res, 429, 'RESEND_TOO_SOON');
      expectRetryAfter(res);
    });

    it('an immediate resend after the sign-up is 429, and sends no mail', async () => {
      const { app, mailer } = await signedUpApp();
      const res = await postResend(app, { email: validBody.email });
      expectError(res, 429, 'RESEND_TOO_SOON');
      expectRetryAfter(res);
      expect(mailer.sent).toHaveLength(1);
      expect(mailer.calls).toBe(1);
    });

    it('edge: 59.999 s after the sign-up is refused, with Retry-After of at least 1', async () => {
      const { app, mailer, clock } = await signedUpApp();
      clock.advance(60 * SECOND - 1);
      const res = await postResend(app, { email: validBody.email });
      expectError(res, 429, 'RESEND_TOO_SOON');
      expectRetryAfter(res);
      expect(mailer.calls).toBe(1);
    });

    it('edge: exactly 60 s after the sign-up is allowed (204)', async () => {
      const { app, clock } = await signedUpApp();
      clock.advance(60 * SECOND);
      expect((await postResend(app, { email: validBody.email })).status).toBe(204);
    });

    it('a 204 resend starts a new 60 s window: 59.999 s later is refused, 60 s later is allowed', async () => {
      const { app, mailer, clock } = await signedUpApp();
      clock.advance(60 * SECOND);
      expect((await postResend(app, { email: validBody.email })).status).toBe(204);
      clock.advance(60 * SECOND - 1);
      expectError(await postResend(app, { email: validBody.email }), 429, 'RESEND_TOO_SOON');
      expect(mailer.sent).toHaveLength(2);
      clock.advance(1);
      expect((await postResend(app, { email: validBody.email })).status).toBe(204);
      expect(mailer.sent).toHaveLength(3);
    });

    it('a refused resend does not restart the window', async () => {
      const { app, clock } = await signedUpApp();
      clock.advance(40 * SECOND);
      expect((await postResend(app, { email: validBody.email })).status).toBe(429);
      clock.advance(20 * SECOND);
      expect((await postResend(app, { email: validBody.email })).status).toBe(204);
    });

    it('counts a repeat sign-up as the last send: a resend within 60 s of it is 429', async () => {
      const { app, mailer, clock } = await signedUpApp();
      clock.advance(60 * SECOND);
      expect((await postSignUp(app, validBody)).status).toBe(200);
      clock.advance(30 * SECOND);
      expectError(await postResend(app, { email: validBody.email }), 429, 'RESEND_TOO_SOON');
      expect(mailer.sent).toHaveLength(2);
    });

    it('counts a resend as the last send: a sign-up within 60 s of it is 429', async () => {
      const { app, mailer, clock } = await signedUpApp();
      clock.advance(60 * SECOND);
      expect((await postResend(app, { email: validBody.email })).status).toBe(204);
      clock.advance(30 * SECOND);
      expectError(await postSignUp(app, validBody), 429, 'RESEND_TOO_SOON');
      expect(mailer.sent).toHaveLength(2);
    });

    it('counts the same email in another case or with spaces (D62)', async () => {
      const { app, mailer } = await signedUpApp();
      const res = await postResend(app, { email: ' Dana@EXAMPLE.com ' });
      expectError(res, 429, 'RESEND_TOO_SOON');
      expect(mailer.sent).toHaveLength(1);
    });

    it('a refused resend leaves the earlier code working', async () => {
      const { app, code } = await signedUpApp();
      expect((await postResend(app, { email: validBody.email })).status).toBe(429);
      expect((await postVerify(app, verifyBody(code))).status).toBe(200);
    });

    it('another email has its own window', async () => {
      const built = buildApp();
      await signUpForCode(built.app, built.mailer);
      built.clock.advance(30 * SECOND);
      const noa = { ...validBody, email: 'noa@example.com' };
      await signUpForCode(built.app, built.mailer, noa);
      // dana is 30 s old, noa is 0 s old: both are inside their window
      expect((await postResend(built.app, { email: 'dana@example.com' })).status).toBe(429);
      expect((await postResend(built.app, { email: 'noa@example.com' })).status).toBe(429);
      built.clock.advance(30 * SECOND);
      // dana is 60 s old: allowed; noa is 30 s old: refused
      expect((await postResend(built.app, { email: 'dana@example.com' })).status).toBe(204);
      expect((await postResend(built.app, { email: 'noa@example.com' })).status).toBe(429);
    });

    it('an invalid body is 400, not 429, even inside the 60 s window', async () => {
      const { app } = await signedUpApp();
      expectError(await postResend(app, { email: 'not-an-email' }), 400, 'VALIDATION_FAILED');
    });
  });

  describe('204 for an email that needs no passcode: the answer reveals nothing', () => {
    it('an unknown email: 204 with no body, no cookie and no mail', async () => {
      const { app, mailer } = buildApp();
      expectNoContent(await postResend(app, { email: 'ghost@example.com' }));
      expect(mailer.calls).toBe(0);
      expect(mailer.sent).toHaveLength(0);
    });

    it('an unknown email asked twice in a row is 204 both times, never 429', async () => {
      const { app, mailer } = buildApp();
      expect((await postResend(app, { email: 'ghost@example.com' })).status).toBe(204);
      expect((await postResend(app, { email: 'ghost@example.com' })).status).toBe(204);
      expect(mailer.calls).toBe(0);
    });

    it('an unknown email creates no account: its sign-up is 201, not 200 or 429', async () => {
      const { app, mailer } = buildApp();
      await postResend(app, { email: validBody.email });
      const res = await postSignUp(app, validBody);
      expect(res.status).toBe(201);
      expect(mailer.sent).toHaveLength(1);
    });

    it('a verified email: 204 and no mail, within 60 s of the last send', async () => {
      const { app, mailer } = await verifiedApp();
      const calls = mailer.calls;
      expectNoContent(await postResend(app, { email: validBody.email }));
      expect(mailer.calls).toBe(calls);
      expect(mailer.sent).toHaveLength(1);
    });

    it('a verified email: 204 and no mail, long after the last send', async () => {
      const { app, mailer, clock } = await verifiedApp();
      clock.advance(10 * MINUTE);
      expectNoContent(await postResend(app, { email: validBody.email }));
      expect(mailer.calls).toBe(1);
    });

    it('a verified email asked many times is 204 every time, never 429', async () => {
      const { app, mailer } = await verifiedApp();
      for (let i = 0; i < 5; i += 1) {
        expect((await postResend(app, { email: validBody.email })).status).toBe(204);
      }
      expect(mailer.calls).toBe(1);
    });

    it('a verified email in another case: 204 and no mail', async () => {
      const { app, mailer } = await verifiedApp();
      expect((await postResend(app, { email: ' DANA@example.com ' })).status).toBe(204);
      expect(mailer.calls).toBe(1);
    });

    it('a verified account still cannot sign up again after a resend (409)', async () => {
      const { app } = await verifiedApp();
      await postResend(app, { email: validBody.email });
      expectError(await postSignUp(app, validBody), 409, 'EMAIL_TAKEN');
    });

    it('an unknown email gets the same status as a known one (no hint which account exists)', async () => {
      const { app, clock } = await signedUpApp();
      clock.advance(60 * SECOND);
      const known = await postResend(app, { email: validBody.email });
      const unknown = await postResend(app, { email: 'ghost@example.com' });
      expect(unknown.status).toBe(known.status);
      expect(unknown.text).toBe(known.text);
    });
  });

  describe('400 VALIDATION_FAILED', () => {
    async function expectRefused(body: unknown): Promise<void> {
      const { app, mailer, clock } = await signedUpApp();
      clock.advance(60 * SECOND);
      const calls = mailer.calls;
      const res = await postResend(app, body);
      expectError(res, 400, 'VALIDATION_FAILED');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(mailer.calls).toBe(calls);
    }

    it('email missing: details names email', async () => {
      const { app } = buildApp();
      const res = await postResend(app, {});
      expectError(res, 400, 'VALIDATION_FAILED');
      expect(detailFields(res)).toEqual(['email']);
    });

    for (const email of ['not-an-email', 'dana@', '@example.com', 'dana@@example.com', 'dana @example.com', '', '   ']) {
      it(`refuses ${JSON.stringify(email)}`, async () => {
        await expectRefused({ email });
      });
    }

    it('refuses an email far over 254 characters', async () => {
      await expectRefused({ email: `${'a'.repeat(300)}@example.com` });
    });

    for (const [name, value] of [
      ['a number', 12345],
      ['null', null],
      ['an array', ['dana@example.com']],
      ['an object', { value: 'dana@example.com' }],
    ] as const) {
      it(`refuses an email that is ${name}`, async () => {
        const { app } = buildApp();
        const res = await postResend(app, { email: value });
        expectError(res, 400, 'VALIDATION_FAILED');
        expect(detailFields(res)).toEqual(['email']);
      });
    }

    it('names email in details for a bad email', async () => {
      const { app } = buildApp();
      const res = await postResend(app, { email: 'nope' });
      expectError(res, 400, 'VALIDATION_FAILED');
      expect(detailFields(res)).toEqual(['email']);
    });

    it('invalid JSON: 400 VALIDATION_FAILED, no mail, no stack trace', async () => {
      const { app, mailer } = buildApp();
      const res = await postResendRaw(app, '{"email": ');
      expectError(res, 400, 'VALIDATION_FAILED');
      expectNoInternals(res);
      expect(mailer.calls).toBe(0);
    });

    for (const [name, raw] of [
      ['an empty array', '[]'],
      ['a JSON string', '"dana@example.com"'],
      ['null', 'null'],
      ['a number', '42'],
    ] as const) {
      it(`${name} instead of an object: 400 VALIDATION_FAILED`, async () => {
        const { app } = buildApp();
        expectError(await postResendRaw(app, raw), 400, 'VALIDATION_FAILED');
      });
    }

    it('no body at all (the body is required): 400 VALIDATION_FAILED', async () => {
      const { app } = buildApp();
      expectError(await request(app).post(RESEND_PATH), 400, 'VALIDATION_FAILED');
    });

    it('the server still works after a bad body: a valid resend is 204', async () => {
      const { app, clock } = await signedUpApp();
      expect((await postResendRaw(app, '{broken')).status).toBe(400);
      clock.advance(60 * SECOND);
      expect((await postResend(app, { email: validBody.email })).status).toBe(204);
    });
  });

  describe('500 INTERNAL_ERROR: the mail cannot be sent (D93)', () => {
    it('answers 500 in the Error shape with no details, no stack and no internal message', async () => {
      const { app, mailer, clock } = await signedUpApp();
      clock.advance(60 * SECOND);
      mailer.failNextSend(new Error(SECRET_MESSAGE));
      const res = await postResend(app, { email: validBody.email });
      expectError(res, 500, 'INTERNAL_ERROR');
      expectNoInternals(res, [SECRET_MESSAGE, 'ECONNREFUSED', '10.0.0.42']);
      expect(Object.keys(res.body as object).sort()).toEqual(['code', 'message']);
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('the failed resend is rolled back: the earlier code still works', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      clock.advance(60 * SECOND);
      mailer.failNextSend();
      expect((await postResend(app, { email: validBody.email })).status).toBe(500);
      expect((await postVerify(app, verifyBody(code))).status).toBe(200);
    });

    it('an immediate resend after the failure works (204, not 429) and sends a new code', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      clock.advance(60 * SECOND);
      mailer.failNextSend();
      expect((await postResend(app, { email: validBody.email })).status).toBe(500);
      const newCode = await resendForCode(app, mailer);
      expect(newCode).toMatch(/^[0-9]{6}$/);
      if (newCode !== code) {
        expectError(await postVerify(app, verifyBody(code)), 401, 'INVALID_PASSCODE');
      }
      expect((await postVerify(app, verifyBody(newCode))).status).toBe(200);
    });

    it('the failed attempt does not restart the 60 s window: sign-up time still counts', async () => {
      const { app, mailer, clock } = await signedUpApp();
      clock.advance(60 * SECOND);
      mailer.failNextSend();
      expect((await postResend(app, { email: validBody.email })).status).toBe(500);
      // 60 s since the last mail that went out, so an immediate retry is allowed
      expect((await postResend(app, { email: validBody.email })).status).toBe(204);
    });

    it('a failed send does not block other emails', async () => {
      const built = buildApp();
      await signUpForCode(built.app, built.mailer);
      built.clock.advance(60 * SECOND);
      built.mailer.failNextSend();
      expect((await postResend(built.app, { email: validBody.email })).status).toBe(500);
      const res = await postSignUp(built.app, { ...validBody, email: 'noa@example.com' });
      expect(res.status).toBe(201);
    });
  });

  describe('what no response may show', () => {
    it('sends no Access-Control-Allow-Origin header, with or without an Origin header (D5)', async () => {
      const headerSets: Array<Record<string, string>> = [{}, { Origin: 'https://evil.example' }];
      for (const headers of headerSets) {
        const { app, clock } = await signedUpApp();
        const tooSoon = await postResend(app, { email: validBody.email }, headers);
        clock.advance(60 * SECOND);
        const ok = await postResend(app, { email: validBody.email }, headers);
        const unknown = await postResend(app, { email: 'ghost@example.com' }, headers);
        const bad = await postResend(app, { email: 'nope' }, headers);
        for (const res of [tooSoon, ok, unknown, bad]) {
          expect(res.headers['access-control-allow-origin']).toBeUndefined();
        }
      }
    });

    it('sends no CORS header on a preflight request either', async () => {
      const { app } = buildApp();
      const res = await request(app)
        .options(RESEND_PATH)
        .set('Origin', 'https://evil.example')
        .set('Access-Control-Request-Method', 'POST');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('never shows the passcode or the password in any response body, and sets no cookie', async () => {
      const built = buildApp();
      const canary = 'Canary-Pass-Word-9137';
      await signUpForCode(built.app, built.mailer, { ...validBody, password: canary });
      const tooSoon = await postResend(built.app, { email: validBody.email });
      built.clock.advance(60 * SECOND);
      const ok = await postResend(built.app, { email: validBody.email });
      const bad = await postResend(built.app, { email: 'nope' });
      const codes = built.mailer.sent.map((m) => m.code);
      for (const res of [tooSoon, ok, bad]) {
        expect(res.text).not.toContain(canary);
        for (const code of codes) {
          expect(res.text).not.toContain(code);
        }
        expect(res.headers['set-cookie']).toBeUndefined();
      }
    });

    it('gives every error body `code` and `message`, and `details` only with VALIDATION_FAILED', async () => {
      const { app } = await signedUpApp();
      expectError(await postResend(app, { email: validBody.email }), 429, 'RESEND_TOO_SOON');
      expectError(await postResend(app, { email: 'nope' }), 400, 'VALIDATION_FAILED');
    });
  });
});
