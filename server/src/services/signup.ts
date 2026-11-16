// Sign-up (spec `signUp`, rows 1a-1c and 2a): a new email gets an
// unverified account with a random starting balance and a passcode by mail
// (201); an unverified email gets a new passcode, which replaces the old one
// (200, D10, D61); a verified email gets 409; a repeat inside 60 seconds
// gets 429 with Retry-After.
// D93: the sign-up is saved before the mail goes out, so two requests at
// once cannot both pass the 60-second check, and rolled back if the send
// fails, so an immediate retry works.
import { randomInt } from 'node:crypto';
import type { Deps } from '../app';
import { ApiError } from '../errors';
import { type Account, newVersion } from '../store/store';
import { hashPasscode, newPasscode, PASSCODE_LIFETIME_MS, PASSCODE_TRIES, RESEND_AFTER_MS } from './passcode';
import { hashPassword } from './password';

export interface SignUpInput {
  email: string;
  password: string;
  phone: string;
}

export interface SignUpResult {
  status: 200 | 201;
  email: string;
}

const SWAP_TRIES = 3;

/** D10 and D90: 1,000-10,000 whole shekels, in agorot (D4). */
function startingBalanceAgorot(): number {
  return randomInt(1_000, 10_001) * 100;
}

export async function signUp(deps: Deps, input: SignUpInput): Promise<SignUpResult> {
  const { store, mailer, clock, config } = deps;
  const { email } = input;
  // Cheap checks first, so a request that ends in 409 or 429 never pays for
  // the slow hash; the write below checks again, against what it replaces.
  refuseIfTakenOrTooSoon(await store.getAccount(email), clock.now());
  const passwordHash = await hashPassword(input.password);
  const code = newPasscode();

  for (let attempt = 0; attempt < SWAP_TRIES; attempt += 1) {
    const current = await store.getAccount(email);
    const now = clock.now();
    refuseIfTakenOrTooSoon(current, now);
    const next: Account = {
      ...(current ?? { email, verified: false, balanceAgorot: startingBalanceAgorot() }),
      pending: {
        passwordHash,
        phone: input.phone,
        passcodeHash: hashPasscode(config.passcodeKey, email, code),
        sentAt: now,
        expiresAt: new Date(now.getTime() + PASSCODE_LIFETIME_MS),
        triesLeft: PASSCODE_TRIES,
      },
      version: newVersion(),
    };
    if (!(await store.swapAccount(email, current, next))) continue; // another write came first

    try {
      await mailer.sendPasscode(email, code);
    } catch (err) {
      // D93: put back what was there, under a new version, so no request
      // that read `next` mistakes the restored record for it; a later write
      // by another request stays.
      await store.swapAccount(email, next, current && { ...current, version: newVersion() });
      throw err;
    }
    return { status: current ? 200 : 201, email };
  }
  throw new Error(`sign-up for one email lost ${SWAP_TRIES} write races in a row`);
}

/** 409 for a verified email; 429 with Retry-After inside the 60 s window. */
function refuseIfTakenOrTooSoon(current: Account | undefined, now: Date): void {
  if (current?.verified) {
    throw new ApiError(409, 'EMAIL_TAKEN', 'This email is already registered.');
  }
  if (!current?.pending) return;
  const waitMs = current.pending.sentAt.getTime() + RESEND_AFTER_MS - now.getTime();
  if (waitMs > 0) {
    throw new ApiError(429, 'RESEND_TOO_SOON', 'Wait a minute before asking for a new passcode.', undefined, {
      'Retry-After': String(Math.max(1, Math.ceil(waitMs / 1000))),
    });
  }
}
