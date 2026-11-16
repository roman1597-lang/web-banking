// Passwords (D13, D82): Argon2id at OWASP's minimum, 19 MiB of memory,
// 2 iterations, 1 lane. The PHC string it returns holds the salt and these
// settings, so a later check needs nothing else.
import argon2 from 'argon2';

const OPTIONS = { type: argon2.argon2id, memoryCost: 19 * 1024, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, OPTIONS);
}
