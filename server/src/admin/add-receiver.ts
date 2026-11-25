// Admin only (D123, his pick 2026-11-25). Resend's test sender (D112) mails
// only the account owner, so a second deployed account cannot verify by
// passcode. This makes one verified account that can receive money. Its
// password is random and never shown, so no one can log in as it. A
// deliberate exception to D98 (no seed users in production): one named
// account per run, never a shared, known password.

// `randomBytes(n)` = n bytes from the OS's secure random source.
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../services/password';
import { startingBalanceAgorot } from '../services/signup';
import { type Account, newVersion, type Store } from '../store/store';
import { Email } from '../validation';

/** 'created', or 'exists' when the email already has an account (kept). */
export async function addReceiver(
  store: Store,
  rawEmail: string,
): Promise<'created' | 'exists'> {
  // Trim, lowercase and check, as sign-up does (D62); throws on a bad one.
  const email = Email.parse(rawEmail);
  const account: Account = {
    email,
    verified: true, // no passcode step: the test sender cannot reach it
    balanceAgorot: startingBalanceAgorot(), // D90, as for any sign-up
    // 32 random bytes as text: a password nobody knows, hashed (D89-style).
    passwordHash: await hashPassword(randomBytes(32).toString('base64url')),
    phone: '+972500000000', // a fixed placeholder, as the dev seed uses
    version: newVersion(),
  };
  // `undefined` as the expected account = write only if none exists yet.
  // false = an account was there first: it stays as it was.
  return (await store.swapAccount(email, undefined, account))
    ? 'created'
    : 'exists';
}
