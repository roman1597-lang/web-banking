// Log in with email and password (spec `logIn`, rows 4a, 4b). In order:
// the per-IP and per-email limits (D10, D69) -> 429; an unknown email or a
// wrong password -> 401, the same answer in the same time; the right
// password on an account not verified yet -> 403. Only failures keep
// their counted attempt.
import type { Deps } from '../app';
import { ApiError } from '../errors';
import { AttemptLimiter } from './limiter';
import { verifyNothing, verifyPassword } from './password';

const WINDOW_MS = 15 * 60 * 1000;

export interface LoginLimits {
  perEmail: AttemptLimiter;
  perIp: AttemptLimiter;
}

export function createLoginLimits(): LoginLimits {
  return { perEmail: new AttemptLimiter(5, WINDOW_MS), perIp: new AttemptLimiter(20, WINDOW_MS) };
}

const tooMany = (seconds: number) =>
  new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many failed logins. Try again later.', undefined, {
    'Retry-After': String(seconds),
  });

export async function logIn(deps: Deps, limits: LoginLimits, email: string, password: string, ip: string): Promise<void> {
  const now = deps.clock.now().getTime();
  const ipWait = limits.perIp.take(ip, now);
  if (ipWait > 0) throw tooMany(ipWait);
  const emailWait = limits.perEmail.take(email, now);
  if (emailWait > 0) {
    limits.perIp.giveBack(ip, now); // refused before any check: not a failure
    throw tooMany(emailWait);
  }
  const account = await deps.store.getAccount(email);
  // An unverified account's password is the one its sign-up sent (D61).
  const hash = account?.verified ? account.passwordHash : account?.pending?.passwordHash;
  const ok = hash ? await verifyPassword(hash, password) : (await verifyNothing(password), false);
  if (!ok) throw new ApiError(401, 'INVALID_CREDENTIALS', 'The email or password is wrong.');
  limits.perIp.giveBack(ip, now);
  limits.perEmail.giveBack(email, now);
  if (!account?.verified) throw new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email first.');
}
