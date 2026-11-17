// POST /api/auth/verify (operationId verifyPasscode), written from
// docs/openapi.yaml, diagram 1 in docs/sequence-diagrams.md and the decisions
// D5, D10, D32, D61, D62, D81, D93, D94, D95, D97, before the code exists (D41).
//
// Diagram 1 order for verify: 400, then 5 wrong tries used (429), then expiry
// (401 PASSCODE_EXPIRED), then code and password (401 INVALID_PASSCODE / 200).

import request = require('supertest');
import { describe, it, expect } from '@jest/globals';
import {
  TEST_JWT_SECRET,
  TEST_PASSCODE_KEY,
  buildApp,
  decodeJwt,
  detailFields,
  expectEmailOnly,
  expectError,
  findCookie,
  parseCookies,
  postResend,
  postSignUp,
  postVerify,
  postVerifyRaw,
  resendForNewCode,
  setCookieLines,
  signUpAgainForNewCode,
  signUpForCode,
  signedUpApp,
  testConfig,
  validBody,
  verifiedApp,
  verifyBody,
  wrongCode,
  VERIFY_PATH,
} from './helpers';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const CANARY_PASSWORD = 'Canary-Pass-Word-9137';

function expectNoCookie(res: request.Response): void {
  expect(res.headers['set-cookie']).toBeUndefined();
}

describe('POST /api/auth/verify', () => {
  describe('200 OK: the right code with the sign-up password', () => {
    it('answers 200 with the EmailOnly body', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code));
      expectEmailOnly(res, 200, 'dana@example.com');
    });

    it('trims and lowercases the email in the request and in the answer (D62)', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code, { email: '  Dana@Example.COM \t' }));
      expectEmailOnly(res, 200, 'dana@example.com');
    });

    it('finds an account signed up with a mixed-case email (D62)', async () => {
      const built = buildApp();
      const code = await signUpForCode(built.app, built.mailer, {
        ...validBody,
        email: ' DANA@Example.com ',
      });
      const res = await postVerify(built.app, verifyBody(code, { email: 'dana@example.com' }));
      expectEmailOnly(res, 200, 'dana@example.com');
    });

    it('still works after 4 wrong tries (the 5th try may be the right one)', async () => {
      const { app, code } = await signedUpApp();
      for (let i = 1; i <= 4; i += 1) {
        expectError(await postVerify(app, verifyBody(wrongCode(code, i))), 401, 'INVALID_PASSCODE');
      }
      expectEmailOnly(await postVerify(app, verifyBody(code)), 200, 'dana@example.com');
    });

    it('every code the server sends verifies when sent back as it was sent (25 accounts)', async () => {
      const built = buildApp();
      for (let i = 0; i < 25; i += 1) {
        const email = `user${i}@example.com`;
        const code = await signUpForCode(built.app, built.mailer, { ...validBody, email });
        const res = await postVerify(built.app, verifyBody(code, { email }));
        expectEmailOnly(res, 200, email);
      }
    });

    it('does not show the code or the password in the body', async () => {
      const built = buildApp();
      const code = await signUpForCode(built.app, built.mailer, {
        ...validBody,
        password: CANARY_PASSWORD,
      });
      const res = await postVerify(built.app, verifyBody(code, { password: CANARY_PASSWORD }));
      expect(res.status).toBe(200);
      expect(res.text).not.toContain(CANARY_PASSWORD);
      expect(res.text).not.toContain(code);
      expect(Object.keys(res.body as object)).toEqual(['email']);
    });
  });

  describe('200 OK: the two cookies (D5, D32)', () => {
    it('sets exactly two cookies, access_token and refresh_token', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code));
      expect(res.status).toBe(200);
      expect(setCookieLines(res)).toHaveLength(2);
      expect(parseCookies(res).map((c) => c.name).sort()).toEqual(['access_token', 'refresh_token']);
      expect(findCookie(res, 'access_token')?.value).not.toBe('');
      expect(findCookie(res, 'refresh_token')?.value).not.toBe('');
    });

    it('marks both cookies HttpOnly (D5)', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code));
      expect(parseCookies(res)).toHaveLength(2);
      for (const cookie of parseCookies(res)) {
        expect(cookie.attrs.has('httponly')).toBe(true);
      }
    });

    it('marks both cookies SameSite=Lax, set explicitly (D5)', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code));
      expect(parseCookies(res)).toHaveLength(2);
      for (const cookie of parseCookies(res)) {
        expect(cookie.attrs.get('samesite')?.toLowerCase()).toBe('lax');
      }
    });

    it('access_token: Path=/api and Max-Age=900 (15 minutes, D32)', async () => {
      const { app, code } = await signedUpApp();
      const cookie = findCookie(await postVerify(app, verifyBody(code)), 'access_token');
      expect(cookie?.attrs.get('path')).toBe('/api');
      expect(cookie?.attrs.get('max-age')).toBe('900');
    });

    it('refresh_token: Path=/api/auth and Max-Age=604800 (7 days, D32)', async () => {
      const { app, code } = await signedUpApp();
      const cookie = findCookie(await postVerify(app, verifyBody(code)), 'refresh_token');
      expect(cookie?.attrs.get('path')).toBe('/api/auth');
      expect(cookie?.attrs.get('max-age')).toBe('604800');
    });

    it('neither cookie is Secure while secureCookies is false', async () => {
      const { app, code } = await signedUpApp({ config: testConfig({ secureCookies: false }) });
      const res = await postVerify(app, verifyBody(code));
      expect(parseCookies(res)).toHaveLength(2);
      for (const cookie of parseCookies(res)) {
        expect(cookie.attrs.has('secure')).toBe(false);
      }
    });

    it('both cookies are Secure when secureCookies is true (D32)', async () => {
      const { app, code } = await signedUpApp({ config: testConfig({ secureCookies: true }) });
      const res = await postVerify(app, verifyBody(code));
      expect(res.status).toBe(200);
      expect(parseCookies(res)).toHaveLength(2);
      for (const cookie of parseCookies(res)) {
        expect(cookie.attrs.has('secure')).toBe(true);
        expect(cookie.attrs.has('httponly')).toBe(true);
        expect(cookie.attrs.get('samesite')?.toLowerCase()).toBe('lax');
      }
    });

    it('with secureCookies true the paths and lifetimes are the same', async () => {
      const { app, code } = await signedUpApp({ config: testConfig({ secureCookies: true }) });
      const res = await postVerify(app, verifyBody(code));
      expect(findCookie(res, 'access_token')?.attrs.get('path')).toBe('/api');
      expect(findCookie(res, 'access_token')?.attrs.get('max-age')).toBe('900');
      expect(findCookie(res, 'refresh_token')?.attrs.get('path')).toBe('/api/auth');
      expect(findCookie(res, 'refresh_token')?.attrs.get('max-age')).toBe('604800');
    });
  });

  describe('200 OK: the access token is a JWT (D5, D94, D81)', () => {
    async function accessToken(email = validBody.email): Promise<string> {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code, { email }));
      expect(res.status).toBe(200);
      return findCookie(res, 'access_token')?.value ?? '';
    }

    it('has the header alg HS256 and is signed with jwtSecret', async () => {
      const jwt = decodeJwt(await accessToken());
      expect(jwt.header.alg).toBe('HS256');
      expect(jwt.signedWith(TEST_JWT_SECRET)).toBe(true);
    });

    it('is not signed with the passcode key or any other secret', async () => {
      const jwt = decodeJwt(await accessToken());
      expect(jwt.signedWith(TEST_PASSCODE_KEY)).toBe(false);
      expect(jwt.signedWith('another-secret-another-secret-another')).toBe(false);
    });

    it('has sub = the email', async () => {
      expect(decodeJwt(await accessToken()).payload.sub).toBe('dana@example.com');
    });

    it('has sub = the normalised email when the request used another case (D62)', async () => {
      const jwt = decodeJwt(await accessToken(' DANA@example.com '));
      expect(jwt.payload.sub).toBe('dana@example.com');
    });

    it('has exp - iat = 900 and iat = the fake clock time in seconds', async () => {
      const { app, clock, code } = await signedUpApp();
      clock.advance(30 * SECOND);
      const expectedIat = Math.floor(clock.now().getTime() / 1000);
      const res = await postVerify(app, verifyBody(code));
      const { payload } = decodeJwt(findCookie(res, 'access_token')?.value ?? '');
      expect(payload.iat).toBe(expectedIat);
      expect(Number(payload.exp) - Number(payload.iat)).toBe(900);
    });

    it('takes its time from the clock: a clock set to 2030 gives a 2030 iat', async () => {
      const built = buildApp();
      built.clock.set(new Date('2030-06-15T08:00:00.000Z'));
      const code = await signUpForCode(built.app, built.mailer);
      built.clock.advance(10 * SECOND);
      const res = await postVerify(built.app, verifyBody(code));
      const { payload } = decodeJwt(findCookie(res, 'access_token')?.value ?? '');
      expect(payload.iat).toBe(Math.floor(new Date('2030-06-15T08:00:10.000Z').getTime() / 1000));
      expect(Number(payload.exp) - Number(payload.iat)).toBe(900);
    });

    it('holds no password in its claims', async () => {
      const built = buildApp();
      const code = await signUpForCode(built.app, built.mailer, {
        ...validBody,
        password: CANARY_PASSWORD,
      });
      const res = await postVerify(built.app, verifyBody(code, { password: CANARY_PASSWORD }));
      const jwt = decodeJwt(findCookie(res, 'access_token')?.value ?? '');
      expect(JSON.stringify(jwt.payload)).not.toContain(CANARY_PASSWORD);
    });
  });

  describe('200 OK: the refresh token (D32, D95)', () => {
    it('is 43 base64url characters (32 random bytes)', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code));
      expect(findCookie(res, 'refresh_token')?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it('is not the access token and holds no JWT dots', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code));
      expect(findCookie(res, 'refresh_token')?.value).not.toBe(findCookie(res, 'access_token')?.value);
      expect(findCookie(res, 'refresh_token')?.value).not.toContain('.');
    });

    it('is different on each verify (10 accounts, 10 different tokens)', async () => {
      const built = buildApp();
      const tokens = new Set<string>();
      for (let i = 0; i < 10; i += 1) {
        const email = `user${i}@example.com`;
        const code = await signUpForCode(built.app, built.mailer, { ...validBody, email });
        const res = await postVerify(built.app, verifyBody(code, { email }));
        const token = findCookie(res, 'refresh_token')?.value ?? '';
        expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
        tokens.add(token);
      }
      expect(tokens.size).toBe(10);
    });
  });

  describe('401 INVALID_PASSCODE (D10, D61)', () => {
    it('a wrong code with the right password', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(wrongCode(code)));
      expectError(res, 401, 'INVALID_PASSCODE');
      expectNoCookie(res);
    });

    it('the right code with another password', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code, { password: 'another long password 1' }));
      expectError(res, 401, 'INVALID_PASSCODE');
      expectNoCookie(res);
    });

    it('a wrong code with a wrong password', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(wrongCode(code), { password: 'another long password 1' }));
      expectError(res, 401, 'INVALID_PASSCODE');
    });

    it('an unknown email', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code, { email: 'ghost@example.com' }));
      expectError(res, 401, 'INVALID_PASSCODE');
      expectNoCookie(res);
    });

    it('an unknown email on an app with no accounts at all', async () => {
      const { app } = buildApp();
      const res = await postVerify(app, verifyBody('123456'));
      expectError(res, 401, 'INVALID_PASSCODE');
      expectNoCookie(res);
    });

    it('a password that differs only by case', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code, { password: validBody.password.toUpperCase() }));
      expectError(res, 401, 'INVALID_PASSCODE');
    });

    it('a password with a trailing space (the password is never trimmed)', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code, { password: `${validBody.password} ` }));
      expectError(res, 401, 'INVALID_PASSCODE');
    });

    describe('a password that does not match is 401 at any length up to 64, never 400', () => {
      const lengths = [0, 1, 14, 15, 63, 64];
      for (const length of lengths) {
        it(`${length} characters`, async () => {
          const { app, code } = await signedUpApp();
          const res = await postVerify(app, verifyBody(code, { password: 'x'.repeat(length) }));
          expectError(res, 401, 'INVALID_PASSCODE');
          expectNoCookie(res);
        });
      }
    });

    it('a failed try does not use up the code: the right code and password still work after it', async () => {
      const { app, code } = await signedUpApp();
      expect((await postVerify(app, verifyBody(wrongCode(code)))).status).toBe(401);
      expectEmailOnly(await postVerify(app, verifyBody(code)), 200, 'dana@example.com');
    });

    it('answers the same for an unknown email as for a wrong code (same status and code)', async () => {
      const { app, code } = await signedUpApp();
      const wrong = await postVerify(app, verifyBody(wrongCode(code)));
      const unknown = await postVerify(app, verifyBody(wrongCode(code), { email: 'ghost@example.com' }));
      expect(unknown.status).toBe(wrong.status);
      expect((unknown.body as { code: string }).code).toBe((wrong.body as { code: string }).code);
    });

    describe('an already verified account (no passcode waits)', () => {
      it('the same code and password again is 401', async () => {
        const { app, code } = await verifiedApp();
        const res = await postVerify(app, verifyBody(code));
        expectError(res, 401, 'INVALID_PASSCODE');
        expectNoCookie(res);
      });

      it('a wrong code is 401, and never 429 however many tries (7 tries)', async () => {
        const { app, code } = await verifiedApp();
        for (let i = 1; i <= 7; i += 1) {
          const res = await postVerify(app, verifyBody(wrongCode(code, i)));
          expectError(res, 401, 'INVALID_PASSCODE');
          expectNoCookie(res);
        }
      });

      it('is still 401 after the code would have expired', async () => {
        const { app, clock, code } = await verifiedApp();
        clock.advance(10 * MINUTE);
        expectError(await postVerify(app, verifyBody(code)), 401, 'INVALID_PASSCODE');
      });
    });

    describe('after a repeat sign-up the earlier sign-up is dead (D61)', () => {
      const passwordB = 'another long password 1';
      const bodyB = { ...validBody, password: passwordB, phone: '+14155550123' };

      async function twoSignUps() {
        const built = buildApp();
        const codeA = await signUpForCode(built.app, built.mailer);
        const codeB = await signUpAgainForNewCode(built.app, built.mailer, built.clock, codeA, bodyB);
        return { ...built, codeA, codeB };
      }

      it('the earlier code with the earlier password is 401', async () => {
        const { app, codeA } = await twoSignUps();
        expectError(await postVerify(app, verifyBody(codeA)), 401, 'INVALID_PASSCODE');
      });

      it('the earlier code with the new password is 401', async () => {
        const { app, codeA } = await twoSignUps();
        expectError(await postVerify(app, verifyBody(codeA, { password: passwordB })), 401, 'INVALID_PASSCODE');
      });

      it('the new code with the earlier password is 401', async () => {
        const { app, codeB } = await twoSignUps();
        expectError(await postVerify(app, verifyBody(codeB)), 401, 'INVALID_PASSCODE');
      });

      it('the new code with the new password is 200', async () => {
        const { app, codeB } = await twoSignUps();
        expectEmailOnly(await postVerify(app, verifyBody(codeB, { password: passwordB })), 200, 'dana@example.com');
      });

      it('the earlier password no longer works even after the new account is verified', async () => {
        const { app, codeA, codeB } = await twoSignUps();
        expect((await postVerify(app, verifyBody(codeB, { password: passwordB }))).status).toBe(200);
        expectError(await postVerify(app, verifyBody(codeA)), 401, 'INVALID_PASSCODE');
      });
    });
  });

  describe('401 PASSCODE_EXPIRED: older than 5 minutes (D10)', () => {
    it('edge: exactly 5 minutes after the send it still works', async () => {
      const { app, clock, code } = await signedUpApp();
      clock.advance(5 * MINUTE);
      expectEmailOnly(await postVerify(app, verifyBody(code)), 200, 'dana@example.com');
    });

    it('edge: 5 minutes plus 1 ms is expired', async () => {
      const { app, clock, code } = await signedUpApp();
      clock.advance(5 * MINUTE + 1);
      const res = await postVerify(app, verifyBody(code));
      expectError(res, 401, 'PASSCODE_EXPIRED');
      expectNoCookie(res);
    });

    it('edge: 4 minutes 59.999 s still works', async () => {
      const { app, clock, code } = await signedUpApp();
      clock.advance(5 * MINUTE - 1);
      expect((await postVerify(app, verifyBody(code))).status).toBe(200);
    });

    it('a long-expired code (1 hour) is expired', async () => {
      const { app, clock, code } = await signedUpApp();
      clock.advance(60 * MINUTE);
      expectError(await postVerify(app, verifyBody(code)), 401, 'PASSCODE_EXPIRED');
    });

    it('expiry is checked before the code: a wrong code on an expired passcode is PASSCODE_EXPIRED', async () => {
      const { app, clock, code } = await signedUpApp();
      clock.advance(5 * MINUTE + 1);
      expectError(await postVerify(app, verifyBody(wrongCode(code))), 401, 'PASSCODE_EXPIRED');
    });

    it('expiry is checked before the password: a wrong password on an expired passcode is PASSCODE_EXPIRED', async () => {
      const { app, clock, code } = await signedUpApp();
      clock.advance(5 * MINUTE + 1);
      const res = await postVerify(app, verifyBody(code, { password: 'another long password 1' }));
      expectError(res, 401, 'PASSCODE_EXPIRED');
    });

    it('the 5 minutes run from the latest send: a resend gives a new 5 minutes', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      clock.advance(4 * MINUTE);
      const newCode = await resendForNewCode(app, mailer, clock, code); // sent at +5 min
      clock.advance(5 * MINUTE); // 5 min after the resend, 10 min after sign-up
      expectEmailOnly(await postVerify(app, verifyBody(newCode)), 200, 'dana@example.com');
    });

    it('the new code from a resend expires 5 minutes and 1 ms after the resend', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      const newCode = await resendForNewCode(app, mailer, clock, code);
      clock.advance(5 * MINUTE + 1);
      expectError(await postVerify(app, verifyBody(newCode)), 401, 'PASSCODE_EXPIRED');
    });

    it('after expiry a resend (60 s later) gives a code that works', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      clock.advance(10 * MINUTE);
      expectError(await postVerify(app, verifyBody(code)), 401, 'PASSCODE_EXPIRED');
      const newCode = await resendForNewCode(app, mailer, clock, code);
      expectEmailOnly(await postVerify(app, verifyBody(newCode)), 200, 'dana@example.com');
    });
  });

  describe('429 TOO_MANY_TRIES: 5 wrong tries (D10)', () => {
    it('5 wrong codes answer 401 each, then the next try is 429 even with the right code and password', async () => {
      const { app, code } = await signedUpApp();
      for (let i = 1; i <= 5; i += 1) {
        expectError(await postVerify(app, verifyBody(wrongCode(code, i))), 401, 'INVALID_PASSCODE');
      }
      const res = await postVerify(app, verifyBody(code));
      expectError(res, 429, 'TOO_MANY_TRIES');
      expectNoCookie(res);
    });

    it('5 wrong passwords (right code) count as 5 tries, then the right code and password are 429', async () => {
      const { app, code } = await signedUpApp();
      for (let i = 1; i <= 5; i += 1) {
        const res = await postVerify(app, verifyBody(code, { password: `wrong password number ${i}` }));
        expectError(res, 401, 'INVALID_PASSCODE');
      }
      expectError(await postVerify(app, verifyBody(code)), 429, 'TOO_MANY_TRIES');
    });

    it('wrong codes and wrong passwords mixed count together', async () => {
      const { app, code } = await signedUpApp();
      expect((await postVerify(app, verifyBody(wrongCode(code, 1)))).status).toBe(401);
      expect((await postVerify(app, verifyBody(code, { password: 'wrong password number 2' }))).status).toBe(401);
      expect((await postVerify(app, verifyBody(wrongCode(code, 3)))).status).toBe(401);
      expect((await postVerify(app, verifyBody(code, { password: 'wrong password number 4' }))).status).toBe(401);
      expect((await postVerify(app, verifyBody(wrongCode(code, 5)))).status).toBe(401);
      expectError(await postVerify(app, verifyBody(code)), 429, 'TOO_MANY_TRIES');
    });

    it('the same wrong code sent 5 times counts 5 tries', async () => {
      const { app, code } = await signedUpApp();
      for (let i = 1; i <= 5; i += 1) {
        expectError(await postVerify(app, verifyBody(wrongCode(code))), 401, 'INVALID_PASSCODE');
      }
      expectError(await postVerify(app, verifyBody(code)), 429, 'TOO_MANY_TRIES');
    });

    it('edge: the 5th wrong try is still 401, the 6th try (a wrong one) is 429', async () => {
      const { app, code } = await signedUpApp();
      for (let i = 1; i <= 4; i += 1) {
        await postVerify(app, verifyBody(wrongCode(code, i)));
      }
      expectError(await postVerify(app, verifyBody(wrongCode(code, 5))), 401, 'INVALID_PASSCODE');
      expectError(await postVerify(app, verifyBody(wrongCode(code, 6))), 429, 'TOO_MANY_TRIES');
    });

    it('stays 429 on every later try (a 7th and 8th, right or wrong)', async () => {
      const { app, code } = await signedUpApp();
      for (let i = 1; i <= 5; i += 1) {
        await postVerify(app, verifyBody(wrongCode(code, i)));
      }
      expectError(await postVerify(app, verifyBody(code)), 429, 'TOO_MANY_TRIES');
      expectError(await postVerify(app, verifyBody(wrongCode(code, 9))), 429, 'TOO_MANY_TRIES');
      expectError(await postVerify(app, verifyBody(code)), 429, 'TOO_MANY_TRIES');
    });

    it('5 wrong tries outrank expiry (diagram 1 order): an expired, used-up passcode is 429, not 401', async () => {
      const { app, clock, code } = await signedUpApp();
      for (let i = 1; i <= 5; i += 1) {
        await postVerify(app, verifyBody(wrongCode(code, i)));
      }
      clock.advance(5 * MINUTE + 1);
      expectError(await postVerify(app, verifyBody(code)), 429, 'TOO_MANY_TRIES');
    });

    it('an unknown email counts no try and is never 429 (10 tries)', async () => {
      const { app, code } = await signedUpApp();
      for (let i = 1; i <= 10; i += 1) {
        expectError(
          await postVerify(app, verifyBody(wrongCode(code, i), { email: 'ghost@example.com' })),
          401,
          'INVALID_PASSCODE',
        );
      }
      // ...and a real account's tries are untouched by them
      expectEmailOnly(await postVerify(app, verifyBody(code)), 200, 'dana@example.com');
    });

    it('wrong tries on an unknown email leave nothing behind for a later sign-up of that email', async () => {
      const built = buildApp();
      for (let i = 1; i <= 10; i += 1) {
        await postVerify(built.app, verifyBody('123456', { email: 'ghost@example.com' }));
      }
      const ghost = { ...validBody, email: 'ghost@example.com' };
      const code = await signUpForCode(built.app, built.mailer, ghost);
      const res = await postVerify(built.app, verifyBody(code, { email: 'ghost@example.com' }));
      expectEmailOnly(res, 200, 'ghost@example.com');
    });

    it('tries are per account: 5 wrong tries on one do not block another', async () => {
      const built = buildApp();
      const codeA = await signUpForCode(built.app, built.mailer);
      const noa = { ...validBody, email: 'noa@example.com' };
      const codeN = await signUpForCode(built.app, built.mailer, noa);
      for (let i = 1; i <= 5; i += 1) {
        await postVerify(built.app, verifyBody(wrongCode(codeA, i)));
      }
      expectError(await postVerify(built.app, verifyBody(codeA)), 429, 'TOO_MANY_TRIES');
      expectEmailOnly(
        await postVerify(built.app, verifyBody(codeN, { email: 'noa@example.com' })),
        200,
        'noa@example.com',
      );
    });

    it('the same email in another case or with spaces counts on the same account (D62)', async () => {
      const { app, code } = await signedUpApp();
      for (let i = 1; i <= 5; i += 1) {
        await postVerify(app, verifyBody(wrongCode(code, i), { email: '  DANA@Example.com ' }));
      }
      expectError(await postVerify(app, verifyBody(code)), 429, 'TOO_MANY_TRIES');
    });

    it('a request that fails validation (400) counts no try', async () => {
      const { app, code } = await signedUpApp();
      for (let i = 0; i < 6; i += 1) {
        expectError(await postVerify(app, verifyBody('12345')), 400, 'VALIDATION_FAILED');
        expectError(await postVerify(app, verifyBody(code, { password: 'x'.repeat(65) })), 400, 'VALIDATION_FAILED');
      }
      expectEmailOnly(await postVerify(app, verifyBody(code)), 200, 'dana@example.com');
    });

    it('a new passcode from a resend has 5 tries again', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      for (let i = 1; i <= 5; i += 1) {
        await postVerify(app, verifyBody(wrongCode(code, i)));
      }
      expectError(await postVerify(app, verifyBody(code)), 429, 'TOO_MANY_TRIES');
      const newCode = await resendForNewCode(app, mailer, clock, code);
      for (let i = 1; i <= 5; i += 1) {
        expectError(await postVerify(app, verifyBody(wrongCode(newCode, i))), 401, 'INVALID_PASSCODE');
      }
      expectError(await postVerify(app, verifyBody(newCode)), 429, 'TOO_MANY_TRIES');
    });

    it('after a resend the used-up passcode is replaced: the new code works', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      for (let i = 1; i <= 5; i += 1) {
        await postVerify(app, verifyBody(wrongCode(code, i)));
      }
      const newCode = await resendForNewCode(app, mailer, clock, code);
      expectEmailOnly(await postVerify(app, verifyBody(newCode)), 200, 'dana@example.com');
    });

    it('a repeat sign-up also gives 5 fresh tries (D61)', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      for (let i = 1; i <= 5; i += 1) {
        await postVerify(app, verifyBody(wrongCode(code, i)));
      }
      const newCode = await signUpAgainForNewCode(app, mailer, clock, code);
      expectEmailOnly(await postVerify(app, verifyBody(newCode)), 200, 'dana@example.com');
    });
  });

  describe('400 VALIDATION_FAILED (D29, D62)', () => {
    /** One bad request: 400 with `details` naming exactly `fields`, no cookie; the passcode still works after. */
    async function expectRefused(body: unknown, fields: string[]): Promise<void> {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, body);
      expectError(res, 400, 'VALIDATION_FAILED');
      expect(detailFields(res)).toEqual([...fields].sort());
      expectNoCookie(res);
      // no try was counted and nothing was verified
      expectEmailOnly(await postVerify(app, verifyBody(code)), 200, 'dana@example.com');
    }

    describe('missing fields', () => {
      for (const field of ['email', 'passcode', 'password'] as const) {
        it(`${field} missing: details names ${field}`, async () => {
          const body: Record<string, unknown> = verifyBody('123456');
          delete body[field];
          await expectRefused(body, [field]);
        });
      }

      it('an empty object: details names email, passcode and password', async () => {
        await expectRefused({}, ['email', 'passcode', 'password']);
      });
    });

    describe('wrong types', () => {
      const cases: Array<[string, Record<string, unknown>, string]> = [
        ['email is a number', { email: 12345 }, 'email'],
        ['email is null', { email: null }, 'email'],
        ['passcode is a number', { passcode: 123456 }, 'passcode'],
        ['passcode is null', { passcode: null }, 'passcode'],
        ['password is a number', { password: 123456789012345678 }, 'password'],
        ['password is null', { password: null }, 'password'],
      ];
      for (const [name, override, field] of cases) {
        it(`${name}: details names ${field}`, async () => {
          await expectRefused(verifyBody('123456', override), [field]);
        });
      }
    });

    describe('passcode: exactly 6 digits', () => {
      const bad = ['', '1', '12345', '1234567', 'abcdef', '12345a', '12 456', '-12345', '123.45'];
      for (const passcode of bad) {
        it(`refuses ${JSON.stringify(passcode)}`, async () => {
          await expectRefused(verifyBody(passcode), ['passcode']);
        });
      }
    });

    describe('email', () => {
      for (const email of ['not-an-email', 'dana@', '@example.com', '', '   ']) {
        it(`refuses ${JSON.stringify(email)}`, async () => {
          await expectRefused(verifyBody('123456', { email }), ['email']);
        });
      }

      it('an email far over 254 characters is refused', async () => {
        await expectRefused(verifyBody('123456', { email: `${'a'.repeat(300)}@example.com` }), ['email']);
      });
    });

    describe('password: no sign-up length rule, but at most 64 characters', () => {
      it('edge: 65 characters is 400', async () => {
        await expectRefused(verifyBody('123456', { password: 'x'.repeat(65) }), ['password']);
      });

      it('edge: 64 characters is accepted by validation (a mismatch is 401, not 400)', async () => {
        const { app, code } = await signedUpApp();
        const res = await postVerify(app, verifyBody(code, { password: 'x'.repeat(64) }));
        expectError(res, 401, 'INVALID_PASSCODE');
      });

      it('a password over 64 characters is 400 even with the right code', async () => {
        const { app, code } = await signedUpApp();
        const res = await postVerify(app, verifyBody(code, { password: 'x'.repeat(100) }));
        expectError(res, 400, 'VALIDATION_FAILED');
        expect(detailFields(res)).toEqual(['password']);
      });
    });

    it('all three bad at once: one entry per bad field', async () => {
      await expectRefused({ email: 'nope', passcode: 'abc', password: 'x'.repeat(65) }, [
        'email',
        'passcode',
        'password',
      ]);
    });

    it('only the bad fields are named: a bad passcode alone names only passcode', async () => {
      await expectRefused(verifyBody('abc'), ['passcode']);
    });

    describe('a body that is not valid', () => {
      it('invalid JSON: 400 VALIDATION_FAILED, no cookie', async () => {
        const { app } = buildApp();
        const res = await postVerifyRaw(app, '{"email": "dana@example.com", "passcode": ');
        expectError(res, 400, 'VALIDATION_FAILED');
        expectNoCookie(res);
      });

      it('invalid JSON shows no stack trace or parser internals', async () => {
        const { app } = buildApp();
        const res = await postVerifyRaw(app, '{not json');
        expectError(res, 400, 'VALIDATION_FAILED');
        expect(res.text).not.toMatch(/node_modules/);
        expect(res.text).not.toMatch(/\n\s+at\s/);
        expect(res.text).not.toMatch(/"stack"/);
      });

      for (const [name, raw] of [
        ['an empty array', '[]'],
        ['a JSON string', '"dana@example.com"'],
        ['null', 'null'],
        ['a number', '42'],
      ] as const) {
        it(`${name} instead of an object: 400 VALIDATION_FAILED`, async () => {
          const { app } = buildApp();
          expectError(await postVerifyRaw(app, raw), 400, 'VALIDATION_FAILED');
        });
      }

      it('no body at all (the body is required): 400 VALIDATION_FAILED', async () => {
        const { app } = buildApp();
        expectError(await request(app).post(VERIFY_PATH), 400, 'VALIDATION_FAILED');
      });

      it('the server still works after a bad body: a valid verify is 200', async () => {
        const { app, code } = await signedUpApp();
        expect((await postVerifyRaw(app, '{broken')).status).toBe(400);
        expect((await postVerify(app, verifyBody(code))).status).toBe(200);
      });
    });

    it('400 outranks 429: a bad body after 5 wrong tries is still 400', async () => {
      const { app, code } = await signedUpApp();
      for (let i = 1; i <= 5; i += 1) {
        await postVerify(app, verifyBody(wrongCode(code, i)));
      }
      expectError(await postVerify(app, verifyBody('abc')), 400, 'VALIDATION_FAILED');
    });

    it('400 outranks the unknown-email 401', async () => {
      const { app } = buildApp();
      expectError(await postVerify(app, verifyBody('abc', { email: 'ghost@example.com' })), 400, 'VALIDATION_FAILED');
    });
  });

  describe('after a 200 (the account is verified)', () => {
    it('verifying again with the same code and password is 401 INVALID_PASSCODE, no cookie', async () => {
      const { app, code } = await signedUpApp();
      expect((await postVerify(app, verifyBody(code))).status).toBe(200);
      const again = await postVerify(app, verifyBody(code));
      expectError(again, 401, 'INVALID_PASSCODE');
      expectNoCookie(again);
    });

    it('a resend sends nothing and answers 204', async () => {
      const { app, mailer, clock, code } = await signedUpApp();
      expect((await postVerify(app, verifyBody(code))).status).toBe(200);
      const calls = mailer.calls;
      clock.advance(2 * MINUTE);
      const res = await postResend(app, { email: validBody.email });
      expect(res.status).toBe(204);
      expect(mailer.calls).toBe(calls);
      expect(mailer.sent).toHaveLength(1);
    });

    it('a sign-up of that email is 409 EMAIL_TAKEN and sends nothing', async () => {
      const { app, mailer, code } = await signedUpApp();
      expect((await postVerify(app, verifyBody(code))).status).toBe(200);
      const res = await postSignUp(app, validBody);
      expectError(res, 409, 'EMAIL_TAKEN');
      expect(mailer.sent).toHaveLength(1);
    });
  });

  describe('Unicode form of the password: NFKC before hashing (D97)', () => {
    const composed = 'café password xyz'; // U+00E9, one code point
    const decomposed = 'café password xyz'; // "e" + U+0301

    it('sets up the two forms: different strings, the same under NFKC', () => {
      expect(composed).not.toBe(decomposed);
      expect(composed.normalize('NFKC')).toBe(decomposed.normalize('NFKC'));
    });

    it('signed up with the composed form, verified with the decomposed form: 200', async () => {
      const built = buildApp();
      const code = await signUpForCode(built.app, built.mailer, { ...validBody, password: composed });
      const res = await postVerify(built.app, verifyBody(code, { password: decomposed }));
      expectEmailOnly(res, 200, 'dana@example.com');
    });

    it('signed up with the decomposed form, verified with the composed form: 200', async () => {
      const built = buildApp();
      const code = await signUpForCode(built.app, built.mailer, { ...validBody, password: decomposed });
      const res = await postVerify(built.app, verifyBody(code, { password: composed }));
      expectEmailOnly(res, 200, 'dana@example.com');
    });

    it('the same form on both sides still works (200)', async () => {
      const built = buildApp();
      const code = await signUpForCode(built.app, built.mailer, { ...validBody, password: decomposed });
      expectEmailOnly(await postVerify(built.app, verifyBody(code, { password: decomposed })), 200, 'dana@example.com');
    });

    it('NFKC also folds compatibility forms: a full-width letter matches the plain one', async () => {
      const built = buildApp();
      const code = await signUpForCode(built.app, built.mailer, {
        ...validBody,
        password: 'Ｆullwidth-pass-123', // full-width F
      });
      const res = await postVerify(built.app, verifyBody(code, { password: 'Fullwidth-pass-123' }));
      expectEmailOnly(res, 200, 'dana@example.com');
    });

    it('a password that differs after normalising is still 401 ("e" is not "é")', async () => {
      const built = buildApp();
      const code = await signUpForCode(built.app, built.mailer, { ...validBody, password: composed });
      const res = await postVerify(built.app, verifyBody(code, { password: 'cafe password xyz!' }));
      expectError(res, 401, 'INVALID_PASSCODE');
    });

    it('the 15-64 rule counts the password as sent: 8 decomposed "é" (16 as sent, 8 after NFKC) sign up', async () => {
      const built = buildApp();
      const password = 'é'.repeat(8);
      expect(password.length).toBe(16);
      const res = await postSignUp(built.app, { ...validBody, password });
      expect(res.status).toBe(201);
    });

    it('the 15-64 rule counts the password as sent: 33 decomposed "é" (66 as sent, 33 after NFKC) are refused', async () => {
      const built = buildApp();
      const password = 'é'.repeat(33);
      expect(password.length).toBe(66);
      const res = await postSignUp(built.app, { ...validBody, password });
      expectError(res, 400, 'VALIDATION_FAILED');
      expect(detailFields(res)).toEqual(['password']);
      expect(built.mailer.calls).toBe(0);
    });

    it('verify counts the password as sent too: 66 characters as sent is 400', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code, { password: 'é'.repeat(33) }));
      expectError(res, 400, 'VALIDATION_FAILED');
      expect(detailFields(res)).toEqual(['password']);
    });
  });

  describe('what no response may show', () => {
    /** A 200, a 401, a 400, a 429 and a 401 expired, from separate apps. */
    async function allKindsOfResponse(headers: Record<string, string> = {}) {
      const body = { ...validBody, password: CANARY_PASSWORD };

      const ok = buildApp();
      const okCode = await signUpForCode(ok.app, ok.mailer, body);
      const okRes = await postVerify(ok.app, verifyBody(okCode, { password: CANARY_PASSWORD }), headers);

      const bad = buildApp();
      const badCode = await signUpForCode(bad.app, bad.mailer, body);
      const wrongRes = await postVerify(bad.app, verifyBody(wrongCode(badCode), { password: CANARY_PASSWORD }), headers);
      const invalidRes = await postVerify(bad.app, verifyBody('abc', { password: CANARY_PASSWORD }), headers);
      for (let i = 2; i <= 5; i += 1) {
        await postVerify(bad.app, verifyBody(wrongCode(badCode, i), { password: CANARY_PASSWORD }));
      }
      const tooManyRes = await postVerify(bad.app, verifyBody(badCode, { password: CANARY_PASSWORD }), headers);

      const old = buildApp();
      const oldCode = await signUpForCode(old.app, old.mailer, body);
      old.clock.advance(5 * MINUTE + 1);
      const expiredRes = await postVerify(old.app, verifyBody(oldCode, { password: CANARY_PASSWORD }), headers);

      return { okRes, wrongRes, invalidRes, tooManyRes, expiredRes, okCode, badCode, oldCode };
    }

    it('answers each kind with the expected status', async () => {
      const r = await allKindsOfResponse();
      expect([r.okRes.status, r.wrongRes.status, r.invalidRes.status, r.tooManyRes.status, r.expiredRes.status]).toEqual([
        200, 401, 400, 429, 401,
      ]);
    });

    it('never shows the password or the code in any response body', async () => {
      const r = await allKindsOfResponse();
      const pairs: Array<[request.Response, string]> = [
        [r.okRes, r.okCode],
        [r.wrongRes, r.badCode],
        [r.invalidRes, r.badCode],
        [r.tooManyRes, r.badCode],
        [r.expiredRes, r.oldCode],
      ];
      for (const [res, code] of pairs) {
        expect(res.text).not.toContain(CANARY_PASSWORD);
        expect(res.text).not.toContain(code);
        expect(res.text).not.toContain(wrongCode(code));
        expect(res.text.toLowerCase()).not.toContain('"password":');
        expect(res.text.toLowerCase()).not.toContain('"passcode":');
      }
    });

    it('sends no Access-Control-Allow-Origin header, with or without an Origin header (D5)', async () => {
      const headerSets: Array<Record<string, string>> = [{}, { Origin: 'https://evil.example' }];
      for (const headers of headerSets) {
        const r = await allKindsOfResponse(headers);
        for (const res of [r.okRes, r.wrongRes, r.invalidRes, r.tooManyRes, r.expiredRes]) {
          expect(res.headers['access-control-allow-origin']).toBeUndefined();
        }
      }
    });

    it('sends no CORS header on a preflight request either', async () => {
      const { app } = buildApp();
      const res = await request(app)
        .options(VERIFY_PATH)
        .set('Origin', 'https://evil.example')
        .set('Access-Control-Request-Method', 'POST');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('gives every error body `code` and `message`, and `details` only with VALIDATION_FAILED', async () => {
      const r = await allKindsOfResponse();
      expectError(r.wrongRes, 401, 'INVALID_PASSCODE');
      expectError(r.invalidRes, 400, 'VALIDATION_FAILED');
      expectError(r.tooManyRes, 429, 'TOO_MANY_TRIES');
      expectError(r.expiredRes, 401, 'PASSCODE_EXPIRED');
    });

    it('sets a cookie only on the 200', async () => {
      const r = await allKindsOfResponse();
      expect(setCookieLines(r.okRes)).toHaveLength(2);
      for (const res of [r.wrongRes, r.invalidRes, r.tooManyRes, r.expiredRes]) {
        expectNoCookie(res);
      }
    });
  });
});
