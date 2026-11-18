// D93: a failed mail puts back what was there before the request wrote its
// new code, so the earlier code still works and a retry is allowed at once.
// A verify try may write in between (it only counts a try), so a lost swap
// re-reads: while the stored sign-up is still the one this request wrote,
// put back the earlier one, keeping the lower try count so no try is given
// back; once it is anything else, a newer write owns the record and stays.
// ("Roll back" = undo a change that turned out not to be needed.)
import { type Account, type Store, newVersion } from '../store/store';
import { samePending } from './passcode';

const ROLLBACK_TRIES = 3;

// Parameters: `wrote` = the account this request saved; `before` = what was
// there earlier (undefined if this was the first sign-up).
export async function rollBackUnsentCode(store: Store, email: string, wrote: Account,
  before: Account | undefined): Promise<void> {
  // The account as we believe it is stored now.
  let stored: Account | undefined = wrote;
  for (let attempt = 0; attempt < ROLLBACK_TRIES; attempt += 1) {
    // Stop if the record is gone, verified, or no longer holds OUR pending
    // sign-up: someone newer owns it, so we must not overwrite it.
    if (!stored || stored.verified || !samePending(stored.pending, wrote.pending)) return;
    // Try the undo with compare-and-set; `true` means it worked, so we are done.
    if (await store.swapAccount(email, stored, restored(before, stored))) return;
    // The swap lost a race: re-read the real current state and loop again.
    stored = await store.getAccount(email);
  }
}

// Builds the account to put back. (Declared after its use; function
// declarations are "hoisted", so this is allowed.)
function restored(before: Account | undefined, stored: Account): Account | undefined {
  if (!before) return undefined; // the first sign-up: no record was there
  // Keep the LOWER try count of the old and current record: if someone used a
  // try meanwhile, the undo must not hand it back. `?? 0` = 0 if no pending.
  const triesLeft = Math.min(before.pending?.triesLeft ?? 0, stored.pending?.triesLeft ?? 0);
  return {
    ...before,
    // `a && b` returns `b` if `a` is truthy, else `a` (here undefined/false).
    // Spreading that adds `pending` only when the old record had one.
    ...(before.pending && { pending: { ...before.pending, triesLeft } }),
    version: newVersion(), // a fresh version, never reuse an old one
  };
}
