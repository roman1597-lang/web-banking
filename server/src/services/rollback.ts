// D93: a failed mail puts back what was there before the request wrote its
// new code, so the earlier code still works and a retry is allowed at once.
// A verify try may write in between (it only counts a try), so a lost swap
// re-reads: while the stored sign-up is still the one this request wrote,
// put back the earlier one, keeping the lower try count so no try is given
// back; once it is anything else, a newer write owns the record and stays.
import { type Account, type Store, newVersion } from '../store/store';
import { samePending } from './passcode';

const ROLLBACK_TRIES = 3;

export async function rollBackUnsentCode(store: Store, email: string, wrote: Account,
  before: Account | undefined): Promise<void> {
  let stored: Account | undefined = wrote;
  for (let attempt = 0; attempt < ROLLBACK_TRIES; attempt += 1) {
    if (!stored || stored.verified || !samePending(stored.pending, wrote.pending)) return;
    if (await store.swapAccount(email, stored, restored(before, stored))) return;
    stored = await store.getAccount(email);
  }
}

function restored(before: Account | undefined, stored: Account): Account | undefined {
  if (!before) return undefined; // the first sign-up: no record was there
  const triesLeft = Math.min(before.pending?.triesLeft ?? 0, stored.pending?.triesLeft ?? 0);
  return {
    ...before,
    ...(before.pending && { pending: { ...before.pending, triesLeft } }),
    version: newVersion(),
  };
}
