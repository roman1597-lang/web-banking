// Parallel requests on verify and resend, and verify's `default` (500) response.
// Limits: D10 (5 tries, 60 s resend gap); errors: D9, D29.

import { describe, expect, it } from '@jest/globals';
import { createMemoryStore } from '../src/store/memory';
import type { Store } from '../src/store/store';
import {
  buildApp,
  expectError,
  expectNoInternals,
  postResend,
  postVerify,
  setCookieLines,
  signedUpApp,
  validBody,
  verifyBody,
  wrongCode,
} from './helpers';

describe('parallel verify', () => {
  it('20 wrong verifies at once: exactly 5 x 401 INVALID_PASSCODE, 15 x 429 TOO_MANY_TRIES, then the right code is 429', async () => {
    const { app, code } = await signedUpApp();
    const wrong = wrongCode(code);

    const results = await Promise.all(
      Array.from({ length: 20 }, () => postVerify(app, verifyBody(wrong))),
    );

    const unauthorized = results.filter((r) => r.status === 401);
    const tooMany = results.filter((r) => r.status === 429);
    expect(unauthorized).toHaveLength(5);
    expect(tooMany).toHaveLength(15);
    unauthorized.forEach((r) => expectError(r, 401, 'INVALID_PASSCODE'));
    tooMany.forEach((r) => expectError(r, 429, 'TOO_MANY_TRIES'));

    const right = await postVerify(app, verifyBody(code));
    expectError(right, 429, 'TOO_MANY_TRIES');
  });
});

describe('parallel resend', () => {
  it('5 resends at once after the 60 s gap: exactly one 204, the rest 429 RESEND_TOO_SOON, one new mail', async () => {
    const { app, mailer, clock } = await signedUpApp();
    clock.advance(60_000);
    const before = mailer.sent.length;

    const results = await Promise.all(
      Array.from({ length: 5 }, () => postResend(app, { email: validBody.email })),
    );

    const ok = results.filter((r) => r.status === 204);
    const soon = results.filter((r) => r.status === 429);
    expect(ok).toHaveLength(1);
    expect(soon).toHaveLength(4);
    soon.forEach((r) => expectError(r, 429, 'RESEND_TOO_SOON'));
    expect(mailer.sent).toHaveLength(before + 1);
  });
});

describe('verify default response', () => {
  it('a store whose getAccount throws gives 500 INTERNAL_ERROR, no stack text, no Set-Cookie', async () => {
    const inner = createMemoryStore();
    const store: Store = {
      ...inner,
      getAccount: () => {
        throw new Error('boom-secret-store-detail');
      },
    };
    const { app } = buildApp({ store });

    const res = await postVerify(app, verifyBody('123456'));

    expectError(res, 500, 'INTERNAL_ERROR');
    expectNoInternals(res, ['boom-secret-store-detail']);
    expect(setCookieLines(res)).toEqual([]);
  });
});
