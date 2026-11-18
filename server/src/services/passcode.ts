// Passcodes (D10): 6 digits from the OS's cryptographic random source,
// stored only as an HMAC-SHA256 keyed with the server's passcode key (D89).
// The email is part of the HMAC input, so a stored hash fits one account.
// (HMAC = a hash mixed with a secret key: without the key, nobody can
// recompute it, so a stolen database does not reveal the 6-digit codes.)
// `{ a, b, c }` picks three functions out of Node's crypto module.
// `createHmac` = make a keyed hash; `randomInt` = a secure random number;
// `timingSafeEqual` = compare two byte arrays in constant time.
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../errors';
import type { PendingSignUp } from '../store/store';

// Limits from the decision table (D10). Milliseconds: minutes * 60 * 1000.
// `export const` = other files can import these named numbers.
export const PASSCODE_LIFETIME_MS = 5 * 60 * 1000; // D10: expires in 5 minutes
export const PASSCODE_TRIES = 5; // D10: 5 tries
export const RESEND_AFTER_MS = 60 * 1000; // D10: resend after 60 seconds

// Makes a new 6-digit code as text.
export function newPasscode(): string {
  // randomInt(min, max) gives a secure random integer in [min, max). Then
  // `.toString()` makes text and `.padStart(6, '0')` adds leading zeros,
  // so 42 becomes "000042". `1_000_000`: `_` is only a readability separator.
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

// Returns the keyed hash of the code, as a hex string (letters 0-9 and a-f).
// `key`, `email`, `code` are the three inputs; all are text.
export function hashPasscode(key: string, email: string, code: string): string {
  // createHmac('sha256', key) starts the keyed hash; `.update(...)` feeds it
  // data (email + newline + code, so the two parts cannot blur together);
  // `.digest('hex')` returns the result as a hex string.
  // The backticks put `\n` (a newline character) between the two parts.
  return createHmac('sha256', key).update(`${email}\n${code}`).digest('hex');
}

/** Compares in constant time, so the answer's timing tells nothing. */
// Returns true when the code's hash equals the stored hash.
export function passcodeMatches(
  key: string,
  email: string,
  code: string,
  stored: string,
): boolean {
  // `Buffer` = Node's raw-bytes type. Turn both hex strings into bytes.
  // `const given` = the hash of what the user typed.
  const given = Buffer.from(hashPasscode(key, email, code), 'hex');
  // `const kept` = the hash we stored earlier.
  const kept = Buffer.from(stored, 'hex');
  // timingSafeEqual compares all bytes in the same time no matter where they
  // differ (a normal `===` can stop at the first difference, leaking timing).
  // It throws if lengths differ, so check the lengths first; `&&` skips the
  // second part when the first is false.
  return given.length === kept.length && timingSafeEqual(given, kept);
}

/** A new code for a pending sign-up: the same password and phone (D61). */
// `Omit<T, 'a' | 'b'>` = the type T WITHOUT those fields. The first parameter
// only needs the password hash and phone; the code-related fields are made
// here.
// `'a' | 'b'` lists the field names to leave out.
export function freshPending(
  pending: Omit<
    PendingSignUp,
    'passcodeHash' | 'sentAt' | 'expiresAt' | 'triesLeft'
  >,
  passcodeHash: string,
  now: Date,
): PendingSignUp {
  // Build the new pending sign-up object.
  return {
    passwordHash: pending.passwordHash,
    phone: pending.phone,
    passcodeHash,
    sentAt: now,
    // `new Date(ms)` builds a Date from milliseconds since 1970.
    // `now.getTime()` is "now" as ms; adding the lifetime gives the expiry.
    expiresAt: new Date(now.getTime() + PASSCODE_LIFETIME_MS),
    triesLeft: PASSCODE_TRIES, // all 5 tries again
  };
}

/** 429 with Retry-After inside the 60 s window since the last send (D10). */
// Returns nothing; it only throws when the user asks too soon.
// `void` = no return value.
export function refuseIfTooSoon(pending: PendingSignUp, now: Date): void {
  // Time left until a resend is allowed. Positive = still too soon.
  const waitMs = pending.sentAt.getTime() + RESEND_AFTER_MS - now.getTime();
  // `> 0` = still inside the 60-second wait.
  if (waitMs > 0) {
    // 429 = "Too Many Requests". `undefined` skips `details`; the last
    // argument is the headers object. Round up to whole seconds, at least 1.
    throw new ApiError(
      429,
      'RESEND_TOO_SOON',
      'Wait a minute before asking for a new passcode.',
      undefined,
      {
        'Retry-After': String(Math.max(1, Math.ceil(waitMs / 1000))),
      },
    );
  }
}

/** The same sign-up with the same code: the code, the password hash (salted,
 * so unique to one sign-up) and the send time all match. */
// Both may be undefined (no pending sign-up), so check that first.
// `a !== undefined` = "a is set"; the `&&` chain is true only when every
// check passes.
export function samePending(
  a: PendingSignUp | undefined,
  b: PendingSignUp | undefined,
): boolean {
  return (
    a !== undefined &&
    b !== undefined &&
    a.passcodeHash === b.passcodeHash &&
    a.passwordHash === b.passwordHash &&
    // Compare the send times as numbers (milliseconds), since Dates cannot be
    // compared with `===`.
    a.sentAt.getTime() === b.sentAt.getTime()
  );
}
