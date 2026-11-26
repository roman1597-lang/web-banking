// POST /api/auth/signup (operationId signUp), from docs/openapi.yaml and the
// decisions D10, D29, D92, D93, D128: one success, then one test per error status.

// `describe` / `it` / `expect` = Jest test words (see helpers.ts).
import { describe, it, expect } from '@jest/globals';
import { MailRefusedError } from '../src/mailer';
// Helpers from helpers.ts: each builds, sends, or checks something.
import {
  buildApp,
  detailFields,
  expectEmailOnly,
  expectError,
  expectRetryAfter,
  postSignUp,
  validBody,
  verifiedApp,
} from './helpers';

// Top-level group for the endpoint.
describe('POST /api/auth/signup', () => {
  describe('201 Created: a new email', () => {
    it('answers 201 with the EmailOnly body', async () => {
      const { app } = await buildApp();
      const res = await postSignUp(app, validBody);
      expectEmailOnly(res, 201, 'dana@example.com');
    });
  });

  describe('400 VALIDATION_FAILED (D29, D51, D52, D62)', () => {
    it('all three bad at once: one entry per bad field', async () => {
      const { app, mailer } = await buildApp();
      // Three invalid fields in one request.
      const res = await postSignUp(app, {
        email: 'nope',
        password: 'short',
        phone: '123',
      });
      expectError(res, 400, 'VALIDATION_FAILED');
      // One detail per bad field, sorted by name.
      expect(detailFields(res)).toEqual(['email', 'password', 'phone']);
      // A bad request never reaches the mailer: calls stays 0.
      expect(mailer.calls).toBe(0);
    });
  });

  describe('429 RESEND_TOO_SOON: a repeat within 60 s (D10)', () => {
    it(
      'edge: 59.999 s after the first sign-up is refused,' +
        ' with Retry-After of at least 1',
      async () => {
        const { app, clock } = await buildApp();
        await postSignUp(app, validBody);
        // `60 * 1000 - 1` = 59,999 ms: one millisecond short of the window.
        clock.advance(60 * 1000 - 1);
        const res = await postSignUp(app, validBody);
        expectError(res, 429, 'RESEND_TOO_SOON');
        expectRetryAfter(res);
      },
    );
  });

  describe('422 EMAIL_UNDELIVERABLE or 500: the mail cannot be sent (D93, D128)', () => {
    it(
      'a refused address is 422, any other send failure 500; both are ' +
        'rolled back, so an immediate retry is 201, not 429 or 200',
      async () => {
        const { app, mailer } = await buildApp();
        // The provider refuses this address (D128): the user can fix it.
        mailer.failNextSend(new MailRefusedError('refused'));
        expectError(
          await postSignUp(app, validBody),
          422,
          'EMAIL_UNDELIVERABLE',
        );
        // Any other failure is ours: the generic 500.
        mailer.failNextSend();
        expectError(await postSignUp(app, validBody), 500, 'INTERNAL_ERROR');
        // The retry works at once (no 60-second wait), with status 201.
        const retry = await postSignUp(app, validBody);
        expectEmailOnly(retry, 201, 'dana@example.com');
        // Only the retry's mail was delivered.
        expect(mailer.sent).toHaveLength(1);
      },
    );
  });

  describe('409 EMAIL_TAKEN: a verified account has this email (D92)', () => {
    it(
      'answers 409 EMAIL_TAKEN in the Error shape (no ' +
        'details), sends no mail, sets no cookie',
      async () => {
        // An already verified account exists for this email.
        const { app, mailer } = await verifiedApp();
        const res = await postSignUp(app, validBody);
        expectError(res, 409, 'EMAIL_TAKEN');
        // Still only one mail (from the first sign-up): none for this request.
        expect(mailer.sent).toHaveLength(1);
        expect(mailer.calls).toBe(1);
        expect(res.headers['set-cookie']).toBeUndefined();
      },
    );
  });
});
