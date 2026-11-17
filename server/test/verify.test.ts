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

const MINUTE = 60 * 1000;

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
      expect(cookies.map((c) => c.split('=')[0]).sort()).toEqual(['access_token', 'refresh_token']);
      for (const cookie of cookies) {
        expect(cookie).toMatch(/;\s*HttpOnly/i);
      }
    });
  });

  describe('401 INVALID_PASSCODE (D10, D61)', () => {
    it('a wrong code with the right password', async () => {
      const { app, code } = await signedUpApp();
      const res = await postVerify(app, verifyBody(wrongCode(code)));
      expectError(res, 401, 'INVALID_PASSCODE');
      expectNoCookie(res);
    });
  });

  describe('401 PASSCODE_EXPIRED: older than 5 minutes (D10)', () => {
    it('edge: 5 minutes plus 1 ms is expired', async () => {
      const { app, clock, code } = await signedUpApp();
      clock.advance(5 * MINUTE + 1);
      const res = await postVerify(app, verifyBody(code));
      expectError(res, 401, 'PASSCODE_EXPIRED');
      expectNoCookie(res);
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
  });

  describe('400 VALIDATION_FAILED (D29, D62)', () => {
    it('invalid JSON: 400 VALIDATION_FAILED, no cookie', async () => {
      const { app } = buildApp();
      const res = await postVerifyRaw(app, '{"email": "dana@example.com", "passcode": ');
      expectError(res, 400, 'VALIDATION_FAILED');
      expectNoCookie(res);
    });
  });
});
