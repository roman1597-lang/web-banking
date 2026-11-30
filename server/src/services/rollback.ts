// D93: a failed mail puts back what was there before the request wrote its
// new code, so the earlier code still works and a retry is allowed at once.
// A verify try may write in between (it only counts a try), so a lost swap
// re-reads: while the stored sign-up is still the one this request wrote,
// put back the earlier one, keeping the lower try count so no try is given
// back; once it is anything else, a newer write owns the record and stays.
// ("Roll back" = undo a change that turned out not to be needed.)
import { RESEND_AFTER_MS } from '../limits';
// `type Account`, `type Store` = shapes only; `newVersion` = real function.
import { type Account, type Store, newVersion } from '../store/store';
import { samePending } from './passcode';

// How many undo attempts before giving up.
const ROLLBACK_TRIES = 3;

// Parameters: `wrote` = the account this request saved; `before` = what was
// there earlier (undefined if this was the first sign-up).
// `Account | undefined` = the type says "an account, or nothing".
// `Pick<Store, ...>` = only the two store calls used here, so a test can
// pass a small fake (any full Store still fits).
export async function rollBackUnsentCode(
  store: Pick<Store, 'getAccount' | 'swapAccount'>,
  email: string,
  wrote: Account,
  before: Account | undefined,
): Promise<void> {
  // The account as we believe it is stored now.
  // `let` because it changes when we re-read.
  let stored: Account | undefined = wrote;
  for (let attempt = 0; attempt < ROLLBACK_TRIES; attempt += 1) {
    // Stop if someone newer owns the record: we must not overwrite it.
    if (!stillOurs(stored, wrote)) return;
    // Try the undo with compare-and-set; `true` means it worked, so we are
    // done. `restored(...)` builds the account to put back.
    if (await store.swapAccount(email, stored, restored(before, stored)))
      return;
    // The swap lost a race: re-read the real current state and loop again.
    stored = await store.getAccount(email);
  }
  // The last re-read may show a newer owner: then nothing went wrong.
  if (!stillOurs(stored, wrote)) return;
  // Every undo lost (WB-43): the unsent code stays, so a retry waits out the
  // 60 s resend window (D10). Say so in the server log (Render keeps it);
  // the email stays out, since a log is no place for personal data.
  console.warn(
    `D93: the undo lost ${ROLLBACK_TRIES} races in a row; ` +
      `the unsent code stays and a resend waits ${RESEND_AFTER_MS / 1000} s`,
  );
}

// True while the record still holds the pending sign-up this request
// wrote: not gone, not verified, the same code. `stored is Account` tells
// TypeScript that after a true answer, `stored` is not undefined.
// `!stored` = nothing there; `||` = or.
function stillOurs(
  stored: Account | undefined,
  wrote: Account,
): stored is Account {
  return !(
    !stored ||
    stored.verified ||
    !samePending(stored.pending, wrote.pending)
  );
}

// Builds the account to put back. (Declared after its use; function
// declarations are "hoisted", so this is allowed.)
// Hoisted = JavaScript moves function declarations to the top at run time,
// so the order in the file does not matter for functions.
function restored(
  before: Account | undefined,
  stored: Account,
): Account | undefined {
  // `!before` = nothing was there before, so the answer is undefined.
  if (!before) return undefined; // the first sign-up: no record was there
  // Keep the LOWER try count of the old and current record: if someone used a
  // try meanwhile, the undo must not hand it back. `?? 0` = 0 if no pending.
  // `Math.min(a, b)` returns the smaller number.
  const triesLeft = Math.min(
    before.pending?.triesLeft ?? 0,
    stored.pending?.triesLeft ?? 0,
  );
  return {
    ...before,
    // `a && b` returns `b` if `a` is truthy, else `a` (here undefined/false).
    // Spreading that adds `pending` only when the old record had one.
    ...(before.pending && { pending: { ...before.pending, triesLeft } }),
    version: newVersion(), // a fresh version, never reuse an old one
  };
}
