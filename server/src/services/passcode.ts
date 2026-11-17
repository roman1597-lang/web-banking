// Passcodes (D10): 6 digits from the OS's cryptographic random source,
// stored only as an HMAC-SHA256 keyed with the server's passcode key (D89).
// The email is part of the HMAC input, so a stored hash fits one account.
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../errors';
import type { PendingSignUp } from '../store/store';

export const PASSCODE_LIFETIME_MS = 5 * 60 * 1000; // D10: expires in 5 minutes
export const PASSCODE_TRIES = 5; // D10: 5 tries
export const RESEND_AFTER_MS = 60 * 1000; // D10: resend after 60 seconds

export function newPasscode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function hashPasscode(key: string, email: string, code: string): string {
  return createHmac('sha256', key).update(`${email}\n${code}`).digest('hex');
}

/** Compares in constant time, so the answer's timing tells nothing. */
export function passcodeMatches(key: string, email: string, code: string, stored: string): boolean {
  const given = Buffer.from(hashPasscode(key, email, code), 'hex');
  const kept = Buffer.from(stored, 'hex');
  return given.length === kept.length && timingSafeEqual(given, kept);
}

/** A new code for a pending sign-up: the same password and phone (D61). */
export function freshPending(pending: Omit<PendingSignUp, 'passcodeHash' | 'sentAt' | 'expiresAt' | 'triesLeft'>,
  passcodeHash: string, now: Date): PendingSignUp {
  return {
    passwordHash: pending.passwordHash,
    phone: pending.phone,
    passcodeHash,
    sentAt: now,
    expiresAt: new Date(now.getTime() + PASSCODE_LIFETIME_MS),
    triesLeft: PASSCODE_TRIES,
  };
}

/** 429 with Retry-After inside the 60 s window since the last send (D10). */
export function refuseIfTooSoon(pending: PendingSignUp, now: Date): void {
  const waitMs = pending.sentAt.getTime() + RESEND_AFTER_MS - now.getTime();
  if (waitMs > 0) {
    throw new ApiError(429, 'RESEND_TOO_SOON', 'Wait a minute before asking for a new passcode.', undefined, {
      'Retry-After': String(Math.max(1, Math.ceil(waitMs / 1000))),
    });
  }
}

/** The same sign-up with the same code: the code, the password hash (salted,
 * so unique to one sign-up) and the send time all match. */
export function samePending(a: PendingSignUp | undefined, b: PendingSignUp | undefined): boolean {
  return a !== undefined && b !== undefined && a.passcodeHash === b.passcodeHash
    && a.passwordHash === b.passwordHash && a.sentAt.getTime() === b.sentAt.getTime();
}
