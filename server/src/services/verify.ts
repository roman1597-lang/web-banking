// Verify the passcode and log in (spec `verifyPasscode`, rows 2b, 2c;
// diagram 1). In order: 5 wrong tries used -> 429; older than 5 minutes ->
// 401 PASSCODE_EXPIRED; then the code with the password of the sign-up that
// created it (D61) -> 200, or 401 INVALID_PASSCODE for anything else.
// A try is counted BEFORE the code is compared, with the same
// compare-and-set write as sign-up, so requests sent at once each use one
// of the 5 tries: none is checked for free.
// `passcodeMatches` and `samePending` are checks; the password helpers are
// in password.ts.
import type { Deps } from '../app';
import { ApiError } from '../errors';
import { type Account, newVersion, type RefreshToken } from '../store/store';
import { passcodeMatches, samePending } from './passcode';
import { verifyNothing, verifyPassword } from './password';

// The input shape: email, the 6-digit code, and the password.
export interface VerifyInput {
  email: string;
  passcode: string;
  password: string;
}

// How many times to retry on a lost write race.
const SWAP_TRIES = 3;

// A function that BUILDS the error each time (so it has a fresh stack trace).
// `() =>` = no parameters. Arrow functions can return the `new` object.
// One message for every wrong-answer case, so nothing leaks which part failed.
const invalid = () =>
  new ApiError(401, 'INVALID_PASSCODE', 'The passcode is wrong.');

/** The pending sign-up with one try used, or the reason it cannot be tried. */
// Returns the saved account (with one fewer try), or undefined if there is no
// pending sign-up. Throws if no tries are left or the code expired.
// `Promise<Account | undefined>` = resolves to an account or to nothing.
async function useOneTry(
  deps: Deps,
  email: string,
): Promise<Account | undefined> {
  for (let attempt = 0; attempt < SWAP_TRIES; attempt += 1) {
    // Read the account as it is now.
    const current = await deps.store.getAccount(email);
    // Only an unverified account with a pending sign-up can be tried.
    const pending = current && !current.verified ? current.pending : undefined;
    if (!current || !pending) return undefined;
    // `<=` = at or below zero: no tries left, so stop with 429.
    if (pending.triesLeft <= 0) {
      throw new ApiError(
        429,
        'TOO_MANY_TRIES',
        'Too many wrong tries. Ask for a new passcode.',
      );
    }
    // Compare moments in time as numbers (ms): now later than the expiry =
    // expired.
    // `>` = greater than: strictly later than the expiry moment.
    if (deps.clock.now().getTime() > pending.expiresAt.getTime()) {
      throw new ApiError(
        401,
        'PASSCODE_EXPIRED',
        'The passcode has expired. Ask for a new one.',
      );
    }
    // Copy with `triesLeft` reduced by one. Nested spread: copy `current`,
    // replace `pending` with a copy of itself that has the new count.
    // `- 1` takes one try away.
    const next: Account = {
      ...current,
      pending: { ...pending, triesLeft: pending.triesLeft - 1 },
      version: newVersion(),
    };
    // Saved only if nobody else wrote first; otherwise loop and try again.
    // `return next` hands the saved copy back to the caller.
    if (await deps.store.swapAccount(email, current, next)) return next;
  }
  // Every try lost the race: give up with a server error.
  throw new Error(
    `verify for one email lost ${SWAP_TRIES} write races in a row`,
  );
}

/** Marks the account verified with the tried sign-up's password and phone,
 * if that sign-up is still the one waiting. */
// Returns true if the account became verified, false if the situation changed.
// `tried` = the account as this request saw it after the try was counted.
async function markVerified(
  deps: Deps,
  email: string,
  tried: Account,
  token: RefreshToken,
): Promise<boolean> {
  // The pending sign-up this request tried; undefined means nothing to verify.
  const triedPending = tried.pending;
  if (!triedPending) return false;
  for (let attempt = 0; attempt < SWAP_TRIES; attempt += 1) {
    const current = await deps.store.getAccount(email);
    // The same sign-up, not only the same code: a repeat sign-up may draw it.
    // `!current` = gone; `current.verified` = already done.
    if (
      !current ||
      current.verified ||
      !samePending(current.pending, triedPending)
    )
      return false;
    // Rest destructuring: take `pending` out (into `_used`, unused, hence the
    // underscore) and keep every other field in `rest`. This DROPS `pending`
    // from the saved account, since it is no longer needed.
    const { pending: _used, ...rest } = current;
    // The verified account: rest + verified flag + the sign-up's password hash
    // and phone.
    const next: Account = {
      ...rest,
      verified: true,
      passwordHash: triedPending.passwordHash,
      phone: triedPending.phone,
      version: newVersion(),
    };
    // `if (await ...) return true;` = save, and report success if it worked.
    // One transaction (D101): verified + its refresh token, or neither.
    if (await deps.store.swapAccount(email, current, next, token))
      return true;
  }
  // Every try lost the race: give up with a server error.
  throw new Error(
    `verify for one email lost ${SWAP_TRIES} write races in a row`,
  );
}

// The main entry point. Resolves on success; throws an ApiError otherwise.
export async function verifyPasscode(
  deps: Deps,
  input: VerifyInput,
  token: RefreshToken,
): Promise<void> {
  // Pull the three fields out of `input`.
  const { email, passcode, password } = input;
  // Spend one try BEFORE comparing the code, so parallel guesses each cost one.
  const tried = await useOneTry(deps, email);
  // `?.` = read `pending` only when `tried` is set.
  const pending = tried?.pending;
  // No sign-up to check: do a dummy password check (same timing), then fail.
  if (!tried || !pending) {
    await verifyNothing(password, deps.config.passwordCost); // the same time as a wrong password
    throw invalid();
  }
  // Both checks always run, so the timing does not tell which one failed.
  // `const codeOk` = did the 6-digit code match?
  const codeOk = passcodeMatches(
    deps.config.passcodeKey,
    email,
    passcode,
    pending.passcodeHash,
  );
  // `const passwordOk` = did the password match the stored hash?
  const passwordOk = await verifyPassword(pending.passwordHash, password);
  // `||` = or; `!` = not. Fail if either check failed.
  if (!codeOk || !passwordOk) throw invalid();
  // a resend or another verify came first
  // Mark the account verified; if that failed, the situation changed.
  if (!(await markVerified(deps, email, tried, token))) throw invalid();
}
