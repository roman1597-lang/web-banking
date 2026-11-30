// Sign-up (spec `signUp`, rows 1a-1c and 2a): a new email gets an
// unverified account with a random starting balance and a passcode by mail
// (201); an unverified email gets a new passcode, which replaces the old one
// (200, D10, D61); a verified email gets 409; a repeat inside 60 seconds
// gets 429 with Retry-After; an address the mail provider refuses gets 422
// (D128).
// D93: the sign-up is saved before the mail goes out, so two requests at
// once cannot both pass the 60-second check, and rolled back if the send
// fails, so an immediate retry works.
// `randomInt` = Node's secure random integer maker.
import { randomInt } from 'node:crypto';
import type { Deps } from '../app';
import { ApiError } from '../errors';
import {
  MAX_STARTING_BALANCE_SHEKELS,
  MIN_STARTING_BALANCE_SHEKELS,
} from '../limits';
import { MailRefusedError } from '../mailer';
import { type Account, newVersion } from '../store/store';
import {
  freshPending,
  hashPasscode,
  newPasscode,
  refuseIfTooSoon,
} from './passcode';
import { rollBackUnsentCode } from './rollback';
import { hashPassword } from './password';

// What the route passes in (already validated).
// `export interface` = the shape of the input object.
export interface SignUpInput {
  email: string;
  password: string;
  phone: string;
}

// What we return. `200 | 201` = only these two numbers are allowed.
// The `|` means "or": the status must be one of these exact numbers.
export interface SignUpResult {
  status: 200 | 201;
  email: string;
}

// How many times to retry if another request changed the account in between.
const SWAP_TRIES = 3;

/** D10 and D90: 1,000-10,000 whole shekels, in agorot (D4). */
// `export function` = other files can call it (seed.ts does).
export function startingBalanceAgorot(): number {
  // randomInt's upper bound is exclusive, so `+ 1` allows the maximum itself.
  const shekels = randomInt(
    MIN_STARTING_BALANCE_SHEKELS,
    MAX_STARTING_BALANCE_SHEKELS + 1,
  );
  return shekels * 100; // 1 shekel = 100 agorot: always an integer
}

// The main sign-up function. Returns the status and email, or throws.
export async function signUp(
  deps: Deps,
  input: SignUpInput,
): Promise<SignUpResult> {
  // Pull the four things we need out of `deps` and `input`.
  const { store, mailer, clock, config } = deps;
  const { email } = input;
  // Cheap checks first, so a request that ends in 409 or 429 never pays for
  // the slow hash; the write below checks again, against what it replaces.
  refuseIfTakenOrTooSoon(await store.getAccount(email), clock.now());
  // The password hash is slow on purpose: it makes guessing expensive.
  const passwordHash = await hashPassword(
    input.password,
    deps.config.passwordCost,
  ); // slow, on purpose
  // The code is made once; each retry below reuses it.
  const code = newPasscode();

  // Retry loop for lost write races (see resend.ts).
  for (let attempt = 0; attempt < SWAP_TRIES; attempt += 1) {
    // Read what is stored now, and the current time.
    const current = await store.getAccount(email);
    const now = clock.now();
    // checked again: things may have changed
    refuseIfTakenOrTooSoon(current, now);
    // Build the account to save.
    const next: Account = {
      // `current ?? {...}`: keep the existing account, or start a brand-new
      // unverified one with a random balance.
      // `??` = use the right side only when the left is undefined.
      ...(current ?? {
        email,
        verified: false,
        balanceAgorot: startingBalanceAgorot(),
      }),
      // Attach the new pending sign-up (password hash, phone, code hash).
      pending: freshPending(
        { passwordHash, phone: input.phone },
        hashPasscode(config.passcodeKey, email, code),
        now,
      ),
      version: newVersion(),
    };
    // another write came first
    // If the swap failed, `continue` goes round the loop to try again.
    if (!(await store.swapAccount(email, current, next))) continue;

    try {
      // Send the code by mail. If that fails, `catch` runs.
      await mailer.sendPasscode(email, code);
    } catch (err) {
      // D93: put back what was there, under a new version (rollback.ts).
      await rollBackUnsentCode(store, email, next, current);
      // D128: a refused address is the user's to fix; anything else is 500.
      if (err instanceof MailRefusedError) {
        // Keep the reason in the server log (status and name, no address).
        console.warn(`sign-up mail refused: ${err.message}`);
        throw new ApiError(
          422,
          'EMAIL_UNDELIVERABLE',
          "We can't send email to this address.",
        );
      }
      throw err;
    }
    // 200 if the email already had an unverified account, 201 if it is new.
    // `current ? 200 : 201` is the ternary: pick the status by the test.
    return { status: current ? 200 : 201, email };
  }
  // Every try lost the race: give up with a server error.
  throw new Error(
    `sign-up for one email lost ${SWAP_TRIES} write races in a row`,
  );
}

/** 409 for a verified email; 429 with Retry-After inside the 60 s window. */
// Not exported, so only this file can call it. 409 = "Conflict".
// `current?.verified` is true only when the account exists and is verified.
function refuseIfTakenOrTooSoon(current: Account | undefined, now: Date): void {
  if (current?.verified) {
    throw new ApiError(409, 'EMAIL_TAKEN', 'This email is already registered.');
  }
  // `if (x) y;` on one line = run y only when x is set.
  if (current?.pending) refuseIfTooSoon(current.pending, now);
}
