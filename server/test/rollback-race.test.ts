// Regression test for D93 under a race: a passcode mail that fails to send
// rolls back, so the earlier passcode still works and an immediate retry is
// allowed, even when another request writes to the same account while the
// mail is being sent. The race: a wrong-passcode verify (a write: one more
// wrong try) lands inside the failing send.

import { describe, it, expect } from '@jest/globals';
import {
  FakeMailer,
  buildApp,
  expectError,
  expectNoInternals,
  postResend,
  postSignUp,
  postVerify,
  resendForCode,
  signUpForCode,
  validBody,
  verifyBody,
  wrongCode,
} from './helpers';

/**
 * A mailer whose next send first runs `duringNextSend` (the racing request,
 * awaited) and then fails. Later sends behave like the plain fake.
 */
class RacingMailer extends FakeMailer {
  private duringNextSend: (() => Promise<void>) | null = null;

  /** Arm the race for the next send. */
  armRace(race: () => Promise<void>): void {
    this.duringNextSend = race;
  }

  override async sendPasscode(to: string, code: string): Promise<void> {
    const race = this.duringNextSend;
    if (race) {
      this.duringNextSend = null;
      this.calls += 1;
      await race();
      throw new Error('fake mailer failure after the race');
    }
    return super.sendPasscode(to, code);
  }
}

/** A fresh app with a racing mailer and `validBody` signed up; returns code A. */
async function signedUpWithRacingMailer() {
  const mailer = new RacingMailer();
  const built = buildApp({ mailer });
  const codeA = await signUpForCode(built.app, mailer);
  return { app: built.app, clock: built.clock, mailer, codeA };
}

/** The racing request: a wrong 6-digit passcode for the email, answered 401. */
function wrongVerifyDuringSend(
  app: ReturnType<typeof buildApp>['app'],
  codeA: string,
): () => Promise<void> {
  return async () => {
    const res = await postVerify(app, verifyBody(wrongCode(codeA)));
    expectError(res, 401, 'INVALID_PASSCODE');
  };
}

describe('D93 rollback holds when another request writes during the failing send', () => {
  describe('POST /api/auth/passcode/resend, mail fails after a wrong verify', () => {
    it('answers 500 INTERNAL_ERROR with no internals', async () => {
      const { app, clock, mailer, codeA } = await signedUpWithRacingMailer();
      clock.advance(60_000);
      mailer.armRace(wrongVerifyDuringSend(app, codeA));

      const res = await postResend(app, { email: validBody.email });

      expectError(res, 500, 'INTERNAL_ERROR');
      expectNoInternals(res);
    });

    it('the earlier code A still verifies (200)', async () => {
      const { app, clock, mailer, codeA } = await signedUpWithRacingMailer();
      clock.advance(60_000);
      mailer.armRace(wrongVerifyDuringSend(app, codeA));
      const failed = await postResend(app, { email: validBody.email });
      expectError(failed, 500, 'INTERNAL_ERROR');

      const res = await postVerify(app, verifyBody(codeA));

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ email: validBody.email });
    });

    it('an immediate resend with a working mailer is 204, not 429, and sends a mail', async () => {
      const { app, clock, mailer, codeA } = await signedUpWithRacingMailer();
      clock.advance(60_000);
      mailer.armRace(wrongVerifyDuringSend(app, codeA));
      const failed = await postResend(app, { email: validBody.email });
      expectError(failed, 500, 'INTERNAL_ERROR');

      // No clock advance: the failed send must not count as a sent passcode.
      const codeB = await resendForCode(app, mailer);

      // The retry's code is the live one.
      const res = await postVerify(app, verifyBody(codeB));
      expect(res.status).toBe(200);
    });
  });

  describe('POST /api/auth/signup again (unverified email), mail fails after a wrong verify', () => {
    it('answers 500 INTERNAL_ERROR with no internals', async () => {
      const { app, clock, mailer, codeA } = await signedUpWithRacingMailer();
      clock.advance(60_000);
      mailer.armRace(wrongVerifyDuringSend(app, codeA));

      const res = await postSignUp(app, validBody);

      expectError(res, 500, 'INTERNAL_ERROR');
      expectNoInternals(res);
    });

    it('the earlier code A still verifies (200)', async () => {
      const { app, clock, mailer, codeA } = await signedUpWithRacingMailer();
      clock.advance(60_000);
      mailer.armRace(wrongVerifyDuringSend(app, codeA));
      const failed = await postSignUp(app, validBody);
      expectError(failed, 500, 'INTERNAL_ERROR');

      const res = await postVerify(app, verifyBody(codeA));

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ email: validBody.email });
    });

    it('an immediate sign-up retry with a working mailer is 200, not 429', async () => {
      const { app, clock, mailer, codeA } = await signedUpWithRacingMailer();
      clock.advance(60_000);
      mailer.armRace(wrongVerifyDuringSend(app, codeA));
      const failed = await postSignUp(app, validBody);
      expectError(failed, 500, 'INTERNAL_ERROR');

      // No clock advance: the failed send must not count as a sent passcode.
      const codeB = await signUpForCode(app, mailer);

      const res = await postVerify(app, verifyBody(codeB));
      expect(res.status).toBe(200);
    });
  });
});
