// The one store interface (D66): in memory now (memory.ts), Mongoose behind
// the same interface in phase 3. Writes are compare-and-set on a version, so
// a service's check and its write cannot interleave with another request's.
// A version is a random token, never a counter: a deleted record and a later
// one with the same email must never share a version (ABA).
// (Compare-and-set = "write only if nobody changed it since I read it".
// ABA = a value changes A -> B -> A and looks unchanged; random versions
// prevent that.)

// `node:crypto` = Node's built-in cryptography module (the `node:` prefix
// says "built in, not from npm"). randomUUID makes a random unique id.
import { randomUUID } from 'node:crypto';

/** A version token no other write has used (see Account.version). */
export function newVersion(): string {
  return randomUUID();
}

/** A sign-up waiting for its passcode (D10, D61): the code works only with
 * the password and phone sent with the sign-up that created it. */
// A `/** ... */` comment above a declaration shows up when you hover the name
// in VS Code. Field-level ones below do the same for each field.
export interface PendingSignUp {
  passwordHash: string; // the Argon2 hash of the password, never the password
  phone: string;
  /** HMAC-SHA256 of the code (D89), never the code itself. */
  passcodeHash: string;
  sentAt: Date; // when the code was sent (for the 60 s resend rule)
  expiresAt: Date; // after this the code is dead
  triesLeft: number; // wrong guesses still allowed
}

// An account as stored.
export interface Account {
  /** Trimmed and lowercased (D62). */
  email: string;
  verified: boolean;
  /** Integer agorot (D4). */
  balanceAgorot: number;
  /** The login password and phone, set when a passcode is verified. */
  // `?` = optional: absent until verification.
  passwordHash?: string;
  phone?: string;
  pending?: PendingSignUp;
  /** A new random token (newVersion) on every write; swapAccount compares it. */
  version: string;
}

/** A refresh token (D95): only the SHA-256 of the cookie's value is kept. */
export interface RefreshToken {
  hash: string;
  email: string;
  expiresAt: Date;
}

/** A transfer, stored once with a positive amount; the account view signs it. */
export interface Transfer {
  id: string;
  fromEmail: string;
  toEmail: string;
  /** Integer agorot, more than 0 (D4). */
  amountAgorot: number;
  createdAt: Date;
}

// The contract every store (memory now, MongoDB later) must follow. Every
// method returns a Promise because a real database call takes time.
export interface Store {
  // `Account | undefined` = the account, or nothing if there is none.
  getAccount(email: string): Promise<Account | undefined>;
  /** Writes `next` (or deletes, when `next` is undefined) only if the stored
   * account is still `expected`: the same version, or both absent.
   * Returns false, and changes nothing, when another write came first. */
  swapAccount(email: string, expected: Account | undefined, next: Account | undefined): Promise<boolean>;
  putRefreshToken(token: RefreshToken): Promise<void>;
  /** Removes the token and returns it, in one step, so it works once (D32). */
  takeRefreshToken(hash: string): Promise<RefreshToken | undefined>;
  /** The `limit` newest transfers that `email` sent or received, newest first. */
  recentTransfers(email: string, limit: number): Promise<Transfer[]>;
  /** In one step: refuses an unverified or unknown receiver or a low
   * balance, else moves the money and records `transfer`. */
  // The return type is a union of three exact strings, so callers must handle
  // each outcome.
  transfer(transfer: Transfer): Promise<'done' | 'RECEIVER_NOT_FOUND' | 'INSUFFICIENT_FUNDS'>;
}
