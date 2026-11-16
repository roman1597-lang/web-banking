// Passcodes (D10): 6 digits from the OS's cryptographic random source,
// stored only as an HMAC-SHA256 keyed with the server's passcode key (D89).
// The email is part of the HMAC input, so a stored hash fits one account.
import { createHmac, randomInt } from 'node:crypto';

export const PASSCODE_LIFETIME_MS = 5 * 60 * 1000; // D10: expires in 5 minutes
export const PASSCODE_TRIES = 5; // D10: 5 tries
export const RESEND_AFTER_MS = 60 * 1000; // D10: resend after 60 seconds

export function newPasscode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function hashPasscode(key: string, email: string, code: string): string {
  return createHmac('sha256', key).update(`${email}\n${code}`).digest('hex');
}
