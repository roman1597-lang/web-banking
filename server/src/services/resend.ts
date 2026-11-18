// Send a new passcode (spec `resendPasscode`, rows 2a, 6b; diagram 1): an
// unverified email gets a new code for the same sign-up (its password and
// phone, D61) with 5 tries again; inside 60 s of the last send, 429. Any
// other email gets the same 204 and no mail, so the answer reveals nothing.
// A failed mail rolls back, as in sign-up (D93), so the earlier code still
// works and an immediate retry is allowed.
// `../app` is up one folder; the rest are in this folder (`./passcode`).
import type { Deps } from '../app';
// `type Account` = shape only; `newVersion` = real function.
import { type Account, newVersion } from '../store/store';
// Several helpers from passcode.ts, inside braces.
import {
  freshPending,
  hashPasscode,
  newPasscode,
  refuseIfTooSoon,
} from './passcode';
import { rollBackUnsentCode } from './rollback';

// How many times to retry if another request changed the account between our
// read and our write.
const SWAP_TRIES = 3;

// Sends the code. Returns nothing; throws on a 429 or a server failure.
export async function resendPasscode(deps: Deps, email: string): Promise<void> {
  // Destructure four fields out of `deps` into local names.
  const { store, mailer, clock, config } = deps;
  // The new 6-digit code, made once and reused across retries.
  const code = newPasscode(); // the new 6-digit code
  // A classic for loop: start at 0, repeat while < 3, add 1 each time.
  // `let`-style counter: `attempt += 1` adds one.
  for (let attempt = 0; attempt < SWAP_TRIES; attempt += 1) {
    // Read the account, remembering what we saw (its version).
    const current = await store.getAccount(email);
    // Only an UNVERIFIED account with a pending sign-up qualifies.
    // `? :` ternary: take the pending sign-up if the account is unverified,
    // else undefined.
    const pending = current && !current.verified ? current.pending : undefined;
    // `return` with nothing = stop quietly; the route still sends the same 204.
    if (!current || !pending) return; // nothing to send, the same 204
    // The current time, taken from our clock object.
    const now = clock.now();
    refuseIfTooSoon(pending, now); // throws 429 if inside 60 s
    // The new account value: a copy of the old with a fresh pending sign-up
    // and a new version. (`...current` = spread: copy all fields, then
    // override `pending` and `version`.)
    // `const next: Account` = the object must match the Account type.
    const next: Account = {
      ...current,
      pending: freshPending(
        pending,
        hashPasscode(config.passcodeKey, email, code),
        now,
      ),
      version: newVersion(),
    };
    // Compare-and-set: write only if nobody changed it since we read it. If
    // it fails, `continue` jumps to the next loop round and re-reads.
    // `!` = not: a false result means we lost the race.
    if (!(await store.swapAccount(email, current, next))) continue;
    // The write is saved BEFORE sending the mail, so two requests at once
    // cannot both pass the 60 s check.
    try {
      // Send the mail. `await` waits; if it fails, control jumps to `catch`.
      await mailer.sendPasscode(email, code);
    } catch (err) {
      // The mail failed: undo our write, then pass the error on (`throw err`).
      await rollBackUnsentCode(store, email, next, current);
      throw err;
    }
    // Success: leave the function (the loop stops here).
    return; // success
  }
  // Three lost races in a row: very unlikely, so treat it as a server error.
  // A plain `Error` (not ApiError) = becomes a 500 at the error handler.
  throw new Error(
    `resend for one email lost ${SWAP_TRIES} write races in a row`,
  );
}
