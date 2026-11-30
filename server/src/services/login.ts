// Log in with email and password (spec `logIn`, rows 4a, 4b). In order:
// the per-IP and per-email limits (D10, D69) -> 429; an unknown email or a
// wrong password -> 401, the same answer in the same time; the right
// password on an account not verified yet -> 403. Only failures keep
// their counted attempt.
// `../app` and `../errors` are one folder up; `./limiter` and `./password`
// are in this folder.
import type { Deps } from '../app';
import { ApiError } from '../errors';
import {
  LOGIN_FAILURES_PER_EMAIL,
  LOGIN_FAILURES_PER_IP,
  LOGIN_WINDOW_MS,
} from '../limits';
import type { Store } from '../store/store';
import { AttemptLimiter } from './limiter';
import { verifyNothing, verifyPassword } from './password';

// The two counters used together.
// `export interface` = the shape of a pair of limiters.
export interface LoginLimits {
  perEmail: AttemptLimiter; // stops guessing one account's password
  perIp: AttemptLimiter; // stops one machine trying many accounts
}

// `new AttemptLimiter(...)` = at most that many failures per email, or per
// IP address, inside the window (D10, limits.ts).
// `new` builds an object from a class; the values go to its constructor.
export function createLoginLimits(store: Store): LoginLimits {
  return {
    perEmail: new AttemptLimiter(
      store,
      'email:',
      LOGIN_FAILURES_PER_EMAIL,
      LOGIN_WINDOW_MS,
    ),
    perIp: new AttemptLimiter(
      store,
      'ip:',
      LOGIN_FAILURES_PER_IP,
      LOGIN_WINDOW_MS,
    ),
  };
}

// A helper that BUILDS (does not throw) a 429 error. `Retry-After` is the
// standard HTTP header telling the client how many seconds to wait; headers
// are strings, so `String(seconds)` converts the number. `undefined` skips
// the `details` parameter.
// `const tooMany = (seconds) => ...` = an arrow function stored in a constant.
const tooMany = (seconds: number) =>
  new ApiError(
    429,
    'TOO_MANY_ATTEMPTS',
    'Too many failed logins. Try again later.',
    undefined,
    {
      'Retry-After': String(seconds),
    },
  );

// Resolves with nothing on success; throws an ApiError on any failure.
// `async` + `Promise<void>` = it waits (on the store) and returns no value.
export async function logIn(
  deps: Deps,
  limits: LoginLimits,
  email: string,
  password: string,
  ip: string,
): Promise<void> {
  // The current time as a number of milliseconds (`getTime()`).
  const now = deps.clock.now().getTime();
  // take() counts the attempt; `.wait` is 0 if allowed, else the seconds
  // to wait. Count the IP first.
  const ipTaken = await limits.perIp.take(ip, now);
  // `> 0` = a wait is needed, so refuse with the 429 error.
  if (ipTaken.wait > 0) throw tooMany(ipTaken.wait);
  // Same check per email.
  const emailTaken = await limits.perEmail.take(email, now);
  if (emailTaken.wait > 0) {
    await limits.perIp.giveBack(ipTaken); // refused before any check: not a failure
    throw tooMany(emailTaken.wait);
  }
  // Read the account (undefined if the email is unknown).
  const account = await deps.store.getAccount(email);
  // An unverified account's password is the one its sign-up sent (D61).
  // Pick which hash to check: the verified account's, else the pending
  // sign-up's. `account?.x` is undefined when there is no account.
  const hash = account?.verified
    ? account.passwordHash
    : account?.pending?.passwordHash;
  // If there is a hash, check the password against it. Otherwise run
  // `verifyNothing` (a dummy check that takes the same time) and use `false`.
  // `(a, b)` is the comma operator: do `a`, then the value is `b`.
  // Here `false` is the value, so `ok` ends up false in the else branch.
  const ok = hash
    ? await verifyPassword(hash, password)
    : (await verifyNothing(password, deps.config.passwordCost), false);
  // Same message for "no such email" and "wrong password", so an attacker
  // cannot learn which emails are registered.
  // `!ok` = not ok: the password did not match.
  if (!ok)
    throw new ApiError(
      401,
      'INVALID_CREDENTIALS',
      'The email or password is wrong.',
    );
  // The password was right, so this was not a failed attempt: take both counts
  // back.
  await limits.perIp.giveBack(ipTaken);
  await limits.perEmail.giveBack(emailTaken);
  // Right password but the email was never verified: 403 Forbidden.
  // `?.verified` is undefined when there is no account, and `!` makes that a
  // true check too.
  if (!account?.verified)
    throw new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email first.');
}
