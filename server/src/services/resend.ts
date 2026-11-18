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

// How many times to retry if another request changed the account between our
// read and our write.
const SWAP_TRIES = 3;

export async function resendPasscode(deps: Deps, email: string): Promise<void> {
  // Destructure four fields out of `deps` into local names.
  const { store, mailer, clock, config } = deps;
  const code = newPasscode(); // the new 6-digit code
  // A classic for loop: start at 0, repeat while < 3, add 1 each time.
  for (let attempt = 0; attempt < SWAP_TRIES; attempt += 1) {
    // Read the account, remembering what we saw (its version).
    const current = await store.getAccount(email);
    // Only an UNVERIFIED account with a pending sign-up qualifies.
    const pending = current && !current.verified ? current.pending : undefined;
    if (!current || !pending) return; // nothing to send, the same 204
    const now = clock.now();
    refuseIfTooSoon(pending, now); // throws 429 if inside 60 s
    // The new account value: a copy of the old with a fresh pending sign-up
    // and a new version. (`...current` = spread: copy all fields, then
    // override `pending` and `version`.)
    const next: Account = {
      ...current,
      pending: freshPending(pending, hashPasscode(config.passcodeKey, email, code), now),
      version: newVersion(),
    };
    // Compare-and-set: write only if nobody changed it since we read it. If
    // it fails, `continue` jumps to the next loop round and re-reads.
    if (!(await store.swapAccount(email, current, next))) continue;
    // The write is saved BEFORE sending the mail, so two requests at once
    // cannot both pass the 60 s check.
    try {
      await mailer.sendPasscode(email, code);
    } catch (err) {
      // The mail failed: undo our write, then pass the error on (`throw err`).
      await rollBackUnsentCode(store, email, next, current);
      throw err;
    }
    return; // success
  }
  // Three lost races in a row: very unlikely, so treat it as a server error.
  throw new Error(`resend for one email lost ${SWAP_TRIES} write races in a row`);
}
