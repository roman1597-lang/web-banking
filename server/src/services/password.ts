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

// Settings for every hash. `as const` makes the object read-only with exact
// literal types, which the library's types need.
//   memoryCost 19 * 1024 = 19 MiB (it counts KiB); timeCost = iterations;
//   parallelism = threads ("lanes").
// `argon2.argon2id` = which of the three Argon2 variants to use.
const OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19 * 1024,
  timeCost: 2,
  parallelism: 1,
} as const;

// NFKC is a Unicode normal form: look-alike characters (e.g. a letter with
// an accent typed as one char or as two) become the same text.
// `.normalize('NFKC')` is the built-in method that does it.
const form = (password: string) => password.normalize('NFKC');

// Returns a Promise: hashing is slow, so it runs off the main thread.
// No `async` keyword: it returns the library's Promise directly.
export function hashPassword(password: string): Promise<string> {
  return argon2.hash(form(password), OPTIONS);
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

// A cached fake hash, created on first use. `Promise<string> | undefined` =
// not made yet, or a promise of the hash. `let` because it is assigned later.
let dummy: Promise<string> | undefined;

/** Spends one password check's time when there is no hash to check, so an
 * unknown email answers as slowly as a wrong password. */
// `async` + `Promise<void>` = it waits and returns nothing.
export async function verifyNothing(password: string): Promise<void> {
  // `??=` = "assign only if currently undefined": build the fake hash once
  // from random text, then reuse it.
  // `randomBytes(16).toString('hex')` = 16 random bytes shown as 32 letters.
  dummy ??= argon2.hash(randomBytes(16).toString('hex'), OPTIONS);
  // Do a real (slow) check whose result we ignore: only the time matters.
  // The second `await` waits for the cached hash Promise to resolve.
  await argon2.verify(await dummy, form(password));
}
