// The one store interface (D66): in memory now (memory.ts), Mongoose behind
// the same interface in phase 3. Writes are compare-and-set on a version, so
// a service's check and its write cannot interleave with another request's.
// A version is a random token, never a counter: a deleted record and a later
// one with the same email must never share a version (ABA).
import { randomUUID } from 'node:crypto';

/** A version token no other write has used (see Account.version). */
export function newVersion(): string {
  return randomUUID();
}

/** A sign-up waiting for its passcode (D10, D61): the code works only with
 * the password and phone sent with the sign-up that created it. */
export interface PendingSignUp {
  passwordHash: string;
  phone: string;
  /** HMAC-SHA256 of the code (D89), never the code itself. */
  passcodeHash: string;
  sentAt: Date;
  expiresAt: Date;
  triesLeft: number;
}

export interface Account {
  /** Trimmed and lowercased (D62). */
  email: string;
  verified: boolean;
  /** Integer agorot (D4). */
  balanceAgorot: number;
  /** The login password and phone, set when a passcode is verified. */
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

export interface Store {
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
  transfer(transfer: Transfer): Promise<'done' | 'RECEIVER_NOT_FOUND' | 'INSUFFICIENT_FUNDS'>;
}
