// POST /api/auth/passcode/resend (operationId resendPasscode), from
// docs/openapi.yaml, diagram 1 in docs/sequence-diagrams.md and the decisions
// D10, D29, D93: one success, one that hides which accounts exist, then one
// test per error status.

import request = require('supertest');
// `describe` nests groups; `it` is one test; `expect` checks values.
import { describe, it, expect } from '@jest/globals';
import {
  buildApp,
  detailFields,
  expectError,
  expectRetryAfter,
  postResend,
  signedUpApp,
  validBody,
} from './helpers';

// One second, in milliseconds. Used so the clock moves in readable steps.
const SECOND = 1000;
// A fake "secret" error text. The test checks it never reaches the client.
const SECRET_MESSAGE = 'SMTP-connect-ECONNREFUSED-internal-host-10.0.0.42';

// Helper for the no-content answer. `: void` = it only asserts.
function expectNoContent(res: request.Response): void {
  expect(res.status).toBe(204);
  expect(res.text).toBe('');
  // `toBeUndefined()` = the header is absent.
  expect(res.headers['set-cookie']).toBeUndefined();
}

// Top-level group for the endpoint.
describe('POST /api/auth/passcode/resend', () => {
  // A nested `describe` = a sub-group; names read like a list of cases.
  describe(
    '204 No Content: an unverified email, 60 s after ' + 'the last send',
    () => {
      it(
        'answers 204 with no body and no cookie, and sends ' +
          'one new mail to that email',
        async () => {
          const { app, mailer, clock } = await signedUpApp();
          // Move the clock 60 s, so the resend is allowed.
          clock.advance(60 * SECOND);
          const res = await postResend(app, { email: validBody.email });
          expectNoContent(res);
          // Two mails in total: the sign-up's and this resend's.
          expect(mailer.sent).toHaveLength(2);
          // `as { to: string }` = a type assertion: this mail has a `to` field.
          expect((mailer.sent[1] as { to: string }).to).toBe(
            'dana@example.com',
          );
          // `/^[0-9]{6}$/` = a regular expression: exactly six digits.
          expect((mailer.sent[1] as { code: string }).code).toMatch(
            /^[0-9]{6}$/,
          );
        },
      );
    },
  );

  describe('429 RESEND_TOO_SOON: within 60 s of the last send (D10)', () => {
    it(
      'answers 429 RESEND_TOO_SOON in the Error shape ' +
        'with a Retry-After of at least 1',
      async () => {
        const { app, clock } = await signedUpApp();
        // Only 20 s later: still inside the 60-second wait.
        clock.advance(20 * SECOND);
        const res = await postResend(app, { email: validBody.email });
        expectError(res, 429, 'RESEND_TOO_SOON');
        expectRetryAfter(res);
      },
    );
  });

  describe(
    '204 for an email that needs no passcode: the ' + 'answer reveals nothing',
    () => {
      it(
        'an unknown email gets the same status as a known ' +
          'one (no hint which account exists)',
        async () => {
          const { app, clock } = await signedUpApp();
          clock.advance(60 * SECOND);
          const known = await postResend(app, { email: validBody.email });
          const unknown = await postResend(app, { email: 'ghost@example.com' });
          // The same status and the same text: an attacker learns nothing.
          expect(unknown.status).toBe(known.status);
          expect(unknown.text).toBe(known.text);
        },
      );
    },
  );

  describe('400 VALIDATION_FAILED', () => {
    it('email missing: details names email', async () => {
      const { app } = await buildApp();
      // An empty body: the `email` field is missing.
      const res = await postResend(app, {});
      expectError(res, 400, 'VALIDATION_FAILED');
      expect(detailFields(res)).toEqual(['email']);
    });
  });

  describe('500 INTERNAL_ERROR: the mail cannot be sent (D93)', () => {
    it(
      'answers 500 in the Error shape with no details, no' +
        ' stack and no internal message',
      async () => {
        const { app, mailer, clock } = await signedUpApp();
        clock.advance(60 * SECOND);
        // Make the next mail send fail with the secret message.
        mailer.failNextSend(new Error(SECRET_MESSAGE));
        const res = await postResend(app, { email: validBody.email });
        expectError(res, 500, 'INTERNAL_ERROR');
        // `not.toContain` = the secret text must not appear in the reply.
        expect(res.text).not.toContain('ECONNREFUSED');
        // `not.toMatch(/.../)`: no stack trace, no file paths in the reply.
        expect(res.text).not.toMatch(/"stack"|node_modules/);
        expect(res.headers['set-cookie']).toBeUndefined();
      },
    );
  });
});
