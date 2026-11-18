// Dev seed users (D98): two verified accounts at start, so the Postman
// runner can log in without reading a passcode email. loadSettings refuses
// them in production.

// `SeedUsers` is a type (the three seed settings). `type` imports are erased
// at runtime.
import type { SeedUsers } from './config';
// Real functions from the services folder: password hashing and the start
// balance.
import { hashPassword } from './services/password';
import { startingBalanceAgorot } from './services/signup';
// Inline `type` marks which names are types only; `newVersion` is real code.
// `Account` = the shape of a stored account; `Store` = the storage interface.
import { type Account, newVersion, type Store } from './store/store';

// Creates the two accounts in the store. `Promise<void>` = async, no result.
// `store: Store` and `seed: SeedUsers` are the two parameters.
export async function seedUsers(store: Store, seed: SeedUsers): Promise<void> {
  // Hash the password once and share it: both accounts use the same password.
  // `await` waits for the slow Argon2 hash to finish.
  const passwordHash = await hashPassword(seed.password);
  // Loop over an array literal with the two emails. `const email` = one
  // email per turn of the loop.
  for (const email of [seed.email, seed.receiverEmail]) {
    // Build an object that must match the `Account` type; the compiler
    // rejects missing or misspelled fields.
    const account: Account = {
      // `email,` is shorthand for `email: email`.
      email,
      verified: true, // skip the passcode step
      balanceAgorot: startingBalanceAgorot(), // random start, integer agorot
      passwordHash,
      phone: '+972500000000', // a fixed fake number
      version: newVersion(), // random token used for compare-and-set writes
    };
    // swapAccount(email, expected, next): write `next` only if the stored
    // account matches `expected`. `undefined` as expected means "must not
    // exist yet". It returns false if the email is already there.
    // `!` = NOT; the extra parentheses make `await` finish before the `!`.
    // `throw new Error(...)` stops start-up with a message; the backtick
    // string (template literal) inserts `${email}` into the text.
    if (!(await store.swapAccount(email, undefined, account)))
      throw new Error(`seed: ${email} already exists`);
  }
}
