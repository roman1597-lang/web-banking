// "Try the demo" (spec `startDemo`, D125, his picks 2026-11-25). Resend's
// test sender (D112) mails only one address, so a visitor cannot sign up.
// Each call makes a NEW verified account, so visitors never share a
// balance, and nobody can lock it with wrong passwords: it has none.
// MongoDB deletes it 24 hours later (the TTL index in account-model.ts).

// `randomBytes(n)` = n bytes from the OS's secure random source.
import { randomBytes } from 'node:crypto';
import type { Deps } from '../app';
import { ApiError } from '../errors';
import { DEMO_LIFETIME_MS, DEMO_WINDOW_MS, DEMOS_PER_IP } from '../limits';
import { type Account, newVersion, type Store } from '../store/store';
import { AttemptLimiter } from './limiter';
import { startingBalanceAgorot } from './signup';

/** The one demo account that never expires: demo accounts send to it. */
export const DEMO_RECEIVER = 'demo-receiver@example.com';

/** True once a demo account's 24 hours are over (D125, WB-164). MongoDB
 * deletes the account about a minute late, and an access token lasts up
 * to 15 minutes more, so each service that reads a logged-in account asks
 * this. No `expiresAt` (a real account, the demo receiver) = never ends;
 * so would a stored null, as in the store's receiver filter. */
export function hasEnded(
  account: Pick<Account, 'expiresAt'>,
  now: Date,
): boolean {
  // `<=` so an account ending exactly now counts as ended.
  // `!!x` = true when x is set (not undefined, not null).
  return !!account.expiresAt && account.expiresAt <= now;
}

// A fixed placeholder phone, as the admin receiver script uses (D123).
const DEMO_PHONE = '+972500000000';

/** D125: at most 20 demo logins per IP address per hour. Kept in MongoDB
 * like the login limits (D101), so a restart does not reset it. */
export function createDemoLimit(store: Store): AttemptLimiter {
  return new AttemptLimiter(store, 'demo:', DEMOS_PER_IP, DEMO_WINDOW_MS);
}

/** Makes a new demo account (and the receiver, the first time) and returns
 * its email; the route then logs it in. 429 past the per-IP limit. */
export async function startDemo(
  deps: Deps,
  limit: AttemptLimiter,
  ip: string,
): Promise<string> {
  const now = deps.clock.now();
  // Every call counts, success or not, and is never given back: the limit
  // is on how many accounts one address makes, not on failures.
  const taken = await limit.take(ip, now.getTime());
  if (taken.wait > 0) {
    throw new ApiError(
      429,
      'TOO_MANY_DEMOS',
      'Too many demo logins from this network. Try again later.',
      undefined,
      { 'Retry-After': String(taken.wait) },
    );
  }
  await ensureReceiver(deps.store);
  // 8 random bytes as 16 hex characters: two visitors never collide.
  const email = `demo-${randomBytes(8).toString('hex')}@example.com`;
  const account: Account = {
    email,
    verified: true, // no passcode step: the mail could not reach a visitor
    demo: true,
    expiresAt: new Date(now.getTime() + DEMO_LIFETIME_MS),
    balanceAgorot: startingBalanceAgorot(), // D90, as for any sign-up
    // No passwordHash: POST /auth/login has nothing to check, so it always
    // answers 401 for this email, and no Argon2 work is spent per click.
    phone: DEMO_PHONE,
    version: newVersion(),
  };
  // `undefined` as the expected account = write only if none exists yet.
  if (!(await deps.store.swapAccount(email, undefined, account))) {
    throw new Error('startDemo: a random demo email was already taken');
  }
  return email;
}

/** Makes the demo receiver once; a race with another first call is fine:
 * the unique email index keeps one, and the loser's write returns false. */
async function ensureReceiver(store: Store): Promise<void> {
  const found = await store.getAccount(DEMO_RECEIVER);
  if (found?.demo && found.verified) return;
  // A sign-up took the email first (possible where mail reaches anyone,
  // such as dev's Ethereal). Every demo transfer would then get 422 with
  // no visible cause, so fail loudly: the 500 is logged with this text.
  if (found) {
    throw new Error(`startDemo: ${DEMO_RECEIVER} is not a demo account`);
  }
  await store.swapAccount(DEMO_RECEIVER, undefined, {
    email: DEMO_RECEIVER,
    verified: true,
    demo: true, // no expiresAt: it stays
    balanceAgorot: startingBalanceAgorot(),
    phone: DEMO_PHONE,
    version: newVersion(),
  });
}
