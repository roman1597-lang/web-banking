// Passwords (D13, D82): Argon2id at OWASP's minimum, 19 MiB of memory,
// 2 iterations, 1 lane. The PHC string it returns holds the salt and these
// settings, so a later check needs nothing else. D97: the hash input is the
// NFKC form, so the same password typed on two keyboards matches; the
// spec's length rule is checked on the password as sent, before this.
// (Argon2id = a deliberately slow, memory-hungry password hash, so guessing
// at scale is expensive. A "salt" = random bytes mixed in so equal passwords
// give different hashes.)
// `randomBytes` = Node's secure random byte generator.
import { randomBytes } from 'node:crypto';
// A default import: `argon2` is the package's main export.
import argon2 from 'argon2';

// How expensive one hash is. memoryCost counts KiB; timeCost = iterations.
export interface PasswordCost {
  memoryCost: number;
  timeCost: number;
}

// The real cost, OWASP's minimum: 19 * 1024 KiB = 19 MiB, 2 iterations.
// `as const` makes the object read-only.
export const OWASP_COST = { memoryCost: 19 * 1024, timeCost: 2 } as const;

// WB-46: tests pass a light cost through `Config.passwordCost`, so 40
// parallel tests stay under Jest's 5-second limit. Production sets none and
// gets OWASP_COST. A hash stores its own cost, so verify needs no cost.
// `argon2.argon2id` = which of the three Argon2 variants to use;
// parallelism = threads ("lanes").
const options = (cost: PasswordCost) =>
  ({ type: argon2.argon2id, parallelism: 1, ...cost }) as const;

// NFKC is a Unicode normal form: look-alike characters (e.g. a letter with
// an accent typed as one char or as two) become the same text.
// `.normalize('NFKC')` is the built-in method that does it.
const form = (password: string) => password.normalize('NFKC');

// Returns a Promise: hashing is slow, so it runs off the main thread.
// No `async` keyword: it returns the library's Promise directly.
// `cost = OWASP_COST` is a default value: used when the caller passes none.
export function hashPassword(
  password: string,
  cost: PasswordCost = OWASP_COST,
): Promise<string> {
  return argon2.hash(form(password), options(cost));
}

// `true` if `password` matches `hash`. The hash text carries its own salt and
// settings, so no options are passed.
// `Promise<boolean>` = the answer arrives later.
export function verifyPassword(
  hash: string,
  password: string,
): Promise<boolean> {
  return argon2.verify(hash, form(password));
}

// Cached fake hashes, one per cost, created on first use. A `Map` holds
// key -> value pairs; the key is the cost written as text, e.g. "19456/2".
const dummies = new Map<string, Promise<string>>();

/** Spends one password check's time when there is no hash to check, so an
 * unknown email answers as slowly as a wrong password. */
// `async` + `Promise<void>` = it waits and returns nothing. The cost must
// match the real hashes', or the timing would differ.
export async function verifyNothing(
  password: string,
  cost: PasswordCost = OWASP_COST,
): Promise<void> {
  const key = `${cost.memoryCost}/${cost.timeCost}`;
  // Build the fake hash once per cost from random text, then reuse it.
  // `randomBytes(16).toString('hex')` = 16 random bytes shown as 32 letters.
  let dummy = dummies.get(key);
  if (!dummy) {
    dummy = argon2.hash(randomBytes(16).toString('hex'), options(cost));
    dummies.set(key, dummy);
  }
  // Do a real (slow) check whose result we ignore: only the time matters.
  // The second `await` waits for the cached hash Promise to resolve.
  await argon2.verify(await dummy, form(password));
}
