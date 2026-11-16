// The one store interface (D66): in memory now (memory.ts), Mongoose behind
// the same interface in phase 3. Writes are compare-and-set on a version, so
// a service's check and its write cannot interleave with another request's.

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
  /** Bumped on every write; swapAccount compares it. */
  version: number;
}

export interface Store {
  getAccount(email: string): Promise<Account | undefined>;
  /** Writes `next` (or deletes, when `next` is undefined) only if the stored
   * account is still `expected`: the same version, or both absent.
   * Returns false, and changes nothing, when another write came first. */
  swapAccount(email: string, expected: Account | undefined, next: Account | undefined): Promise<boolean>;
}
