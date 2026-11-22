// POST /api/auth/verify (operationId verifyPasscode), from docs/openapi.yaml,
// diagram 1 in docs/sequence-diagrams.md and the decisions D5, D10, D29:
// one success, then one test per error.
//
// Diagram 1 order for verify: 400, then 5 wrong tries used (429), then expiry
// (401 PASSCODE_EXPIRED), then code and password (401 INVALID_PASSCODE / 200).

import request = require('supertest');
import { describe, it, expect } from '@jest/globals';
import {
  buildApp,
  expectError,
  postVerify,
  postVerifyRaw,
  setCookieLines,
  signedUpApp,
  verifyBody,
  wrongCode,
} from './helpers';

// One minute in milliseconds.
const MINUTE = 60 * 1000;

// Checks that a reply set no cookies (a failed verify must log nobody in).
function expectNoCookie(res: request.Response): void {
  expect(res.headers['set-cookie']).toBeUndefined();
}

describe('POST /api/auth/verify', () => {
  describe('200 OK: the two cookies (D5, D32)', () => {
    it('marks both cookies HttpOnly (D5)', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(code));
      expect(res.status).toBe(200);
      const cookies = setCookieLines(res);
      // The two cookie names, sorted, must be exactly these two.
      expect(cookies.map((c) => c.split('=')[0]).sort()).toEqual([
        'access_token',
        'refresh_token',
      ]);
      // `/;\s*HttpOnly/i` = regular expression: a `;`, optional spaces, then
      // HttpOnly. The `i` flag ignores upper and lower case.
      for (const cookie of cookies) {
        expect(cookie).toMatch(/;\s*HttpOnly/i);
      }
    });
  });

  describe('401 INVALID_PASSCODE (D10, D61)', () => {
    it('a wrong code, or the right code with another password', async () => {
      const { app, code } = await signedUpApp();
      // `wrongCode(code)` = a different six-digit code.
      const res = await postVerify(app, verifyBody(wrongCode(code)));
      expectError(res, 401, 'INVALID_PASSCODE');
      expectNoCookie(res);
      // D61: the code works only with its own sign-up's password, so someone
      // who sees the email alone cannot finish the sign-up.
      const other = { ...verifyBody(code), password: 'another password 123' };
      const res2 = await postVerify(app, other);
      expectError(res2, 401, 'INVALID_PASSCODE');
      expectNoCookie(res2);
    });
  });

  describe('401 PASSCODE_EXPIRED: older than 5 minutes (D10)', () => {
    it('edge: 5 minutes plus 1 ms is expired', async () => {
      const { app, clock, code } = await signedUpApp();
      // Advance the fake clock past the 5-minute life of the code.
      clock.advance(5 * MINUTE + 1);
      const res = await postVerify(app, verifyBody(code));
      expectError(res, 401, 'PASSCODE_EXPIRED');
      expectNoCookie(res);
    });
  });

  describe('429 TOO_MANY_TRIES: 5 wrong tries (D10)', () => {
    it(
      '5 wrong codes answer 401 each, then the next try ' +
        'is 429 even with the right code and password',
      async () => {
        const { app, code } = await signedUpApp();
        // `i` goes 1..5 so each wrong code differs (wrongCode adds i).
        for (let i = 1; i <= 5; i += 1) {
          expectError(
            await postVerify(app, verifyBody(wrongCode(code, i))),
            401,
            'INVALID_PASSCODE',
          );
        }
        // The sixth try, with the right code, is still refused: no tries left.
        const res = await postVerify(app, verifyBody(code));
        expectError(res, 429, 'TOO_MANY_TRIES');
        expectNoCookie(res);
      },
    );
  });

  describe('400 VALIDATION_FAILED (D29, D62)', () => {
    it('invalid JSON: 400 VALIDATION_FAILED, no cookie', async () => {
      const { app } = await buildApp();
      // The text is cut off in the middle: it is not valid JSON.
      const res = await postVerifyRaw(
        app,
        '{"email": "dana@example.com", "passcode": ',
      );
      expectError(res, 400, 'VALIDATION_FAILED');
      expectNoCookie(res);
    });
  });
});
