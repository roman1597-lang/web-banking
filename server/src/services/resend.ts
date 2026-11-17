// Send a new passcode (spec `resendPasscode`, rows 2a, 6b; diagram 1): an
// unverified email gets a new code for the same sign-up (its password and
// phone, D61) with 5 tries again; inside 60 s of the last send, 429. Any
// other email gets the same 204 and no mail, so the answer reveals nothing.
// A failed mail rolls back, as in sign-up (D93), so the earlier code still
// works and an immediate retry is allowed.
import type { Deps } from '../app';
import { type Account, newVersion } from '../store/store';
import { freshPending, hashPasscode, newPasscode, refuseIfTooSoon } from './passcode';
import { rollBackUnsentCode } from './rollback';

const SWAP_TRIES = 3;

export async function resendPasscode(deps: Deps, email: string): Promise<void> {
  const { store, mailer, clock, config } = deps;
  const code = newPasscode();
  for (let attempt = 0; attempt < SWAP_TRIES; attempt += 1) {
    const current = await store.getAccount(email);
    const pending = current && !current.verified ? current.pending : undefined;
    if (!current || !pending) return; // nothing to send, the same 204
    const now = clock.now();
    refuseIfTooSoon(pending, now);
    const next: Account = {
      ...current,
      pending: freshPending(pending, hashPasscode(config.passcodeKey, email, code), now),
      version: newVersion(),
    };
    if (!(await store.swapAccount(email, current, next))) continue;
    try {
      await mailer.sendPasscode(email, code);
    } catch (err) {
      await rollBackUnsentCode(store, email, next, current);
      throw err;
    }
    return;
  }
  throw new Error(`resend for one email lost ${SWAP_TRIES} write races in a row`);
}
