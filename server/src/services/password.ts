// Passwords (D13, D82): Argon2id at OWASP's minimum, 19 MiB of memory,
// 2 iterations, 1 lane. The PHC string it returns holds the salt and these
// settings, so a later check needs nothing else. D97: the hash input is the
// NFKC form, so the same password typed on two keyboards matches; the
// spec's length rule is checked on the password as sent, before this.
import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';

const OPTIONS = { type: argon2.argon2id, memoryCost: 19 * 1024, timeCost: 2, parallelism: 1 } as const;

const form = (password: string) => password.normalize('NFKC');

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(form(password), OPTIONS);
}

export function verifyPassword(hash: string, password: string): Promise<boolean> {
  return argon2.verify(hash, form(password));
}

let dummy: Promise<string> | undefined;

/** Spends one password check's time when there is no hash to check, so an
 * unknown email answers as slowly as a wrong password. */
export async function verifyNothing(password: string): Promise<void> {
  dummy ??= argon2.hash(randomBytes(16).toString('hex'), OPTIONS);
  await argon2.verify(await dummy, form(password));
}
