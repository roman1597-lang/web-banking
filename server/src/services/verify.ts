// Verify the passcode and log in (spec `verifyPasscode`, rows 2b, 2c;
// diagram 1). In order: 5 wrong tries used -> 429; older than 5 minutes ->
// 401 PASSCODE_EXPIRED; then the code with the password of the sign-up that
// created it (D61) -> 200, or 401 INVALID_PASSCODE for anything else.
// A try is counted BEFORE the code is compared, with the same
// compare-and-set write as sign-up, so requests sent at once each use one
// of the 5 tries: none is checked for free.
import type { Deps } from '../app';
import { ApiError } from '../errors';
import { type Account, newVersion } from '../store/store';
import { passcodeMatches, samePending } from './passcode';
import { verifyNothing, verifyPassword } from './password';

export interface VerifyInput {
  email: string;
  passcode: string;
  password: string;
}

const SWAP_TRIES = 3;

const invalid = () => new ApiError(401, 'INVALID_PASSCODE', 'The passcode is wrong.');

/** The pending sign-up with one try used, or the reason it cannot be tried. */
async function useOneTry(deps: Deps, email: string): Promise<Account | undefined> {
  for (let attempt = 0; attempt < SWAP_TRIES; attempt += 1) {
    const current = await deps.store.getAccount(email);
    const pending = current && !current.verified ? current.pending : undefined;
    if (!current || !pending) return undefined;
    if (pending.triesLeft <= 0) {
      throw new ApiError(429, 'TOO_MANY_TRIES', 'Too many wrong tries. Ask for a new passcode.');
    }
    if (deps.clock.now().getTime() > pending.expiresAt.getTime()) {
      throw new ApiError(401, 'PASSCODE_EXPIRED', 'The passcode has expired. Ask for a new one.');
    }
    const next: Account = { ...current, pending: { ...pending, triesLeft: pending.triesLeft - 1 }, version: newVersion() };
    if (await deps.store.swapAccount(email, current, next)) return next;
  }
  throw new Error(`verify for one email lost ${SWAP_TRIES} write races in a row`);
}

/** Marks the account verified with the tried sign-up's password and phone,
 * if that sign-up is still the one waiting. */
async function markVerified(deps: Deps, email: string, tried: Account): Promise<boolean> {
  const triedPending = tried.pending;
  if (!triedPending) return false;
  for (let attempt = 0; attempt < SWAP_TRIES; attempt += 1) {
    const current = await deps.store.getAccount(email);
    // The same sign-up, not only the same code: a repeat sign-up may draw it.
    if (!current || current.verified || !samePending(current.pending, triedPending)) return false;
    const { pending: _used, ...rest } = current;
    const next: Account = { ...rest, verified: true, passwordHash: triedPending.passwordHash, phone: triedPending.phone, version: newVersion() };
    if (await deps.store.swapAccount(email, current, next)) return true;
  }
  throw new Error(`verify for one email lost ${SWAP_TRIES} write races in a row`);
}

export async function verifyPasscode(deps: Deps, input: VerifyInput): Promise<void> {
  const { email, passcode, password } = input;
  const tried = await useOneTry(deps, email);
  const pending = tried?.pending;
  if (!tried || !pending) {
    await verifyNothing(password); // the same time as a wrong password
    throw invalid();
  }
  // Both checks always run, so the timing does not tell which one failed.
  const codeOk = passcodeMatches(deps.config.passcodeKey, email, passcode, pending.passcodeHash);
  const passwordOk = await verifyPassword(pending.passwordHash, password);
  if (!codeOk || !passwordOk) throw invalid();
  if (!(await markVerified(deps, email, tried))) throw invalid(); // a resend or another verify came first
}
