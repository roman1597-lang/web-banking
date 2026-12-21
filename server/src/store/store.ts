// The one store interface (D66), built on MongoDB with Mongoose
// (store/mongo/, phase 3). Writes are compare-and-set on a version, so
// a service's check and its write cannot interleave with another request's.
// A version is a random token, never a counter: a deleted record and a later
// one with the same email must never share a version (ABA).
// (Compare-and-set = "write only if nobody changed it since I read it".
// ABA = a value changes A -> B -> A and looks unchanged; random versions
// prevent that.)

// `node:crypto` = Node's built-in cryptography module (the `node:` prefix
// says "built in, not from npm"). randomUUID makes a random unique id.
// `{ randomUUID }` picks one function out of the module.
import { randomUUID } from 'node:crypto';
import { REPLY_KINDS } from '../llm';

/** A version token no other write has used (see Account.version). */
// `export function` = usable from other files. `: string` = it returns text.
export function newVersion(): string {
  // `return` hands back a random id such as "3f2a...-...".
  return randomUUID();
}

/** A sign-up waiting for its passcode (D10, D61): the code works only with
 * the password and phone sent with the sign-up that created it. */
// A `/** ... */` comment above a declaration shows up when you hover the name
// in VS Code. Field-level ones below do the same for each field.
// `interface` = the shape of an object. Each line below is `name: type;`.
export interface PendingSignUp {
  passwordHash: string; // the Argon2 hash of the password, never the password
  phone: string;
  /** HMAC-SHA256 of the code (D89), never the code itself. */
  passcodeHash: string;
  // `Date` = a point in time. Stored as an object, not as text.
  sentAt: Date; // when the code was sent (for the 60 s resend rule)
  expiresAt: Date; // after this the code is dead
  // `number` = a plain JavaScript number (here, a count).
  triesLeft: number; // wrong guesses still allowed
}

// An account as stored.
export interface Account {
  /** Trimmed and lowercased (D62). */
  email: string;
  // `boolean` = true or false. A new account is false until its code is OK.
  verified: boolean;
  /** Integer agorot (D4). */
  balanceAgorot: number;
  /** The login password and phone, set when a passcode is verified. */
  // `?` = optional: absent until verification.
  passwordHash?: string;
  phone?: string;
  // Points to a PendingSignUp (above), or is absent when none is waiting.
  pending?: PendingSignUp;
  /** A "Try the demo" account or the demo receiver (D125): it may send
   * only to another demo account. Absent on every real account. */
  demo?: boolean;
  /** When MongoDB's TTL index deletes this account (D125): demo accounts
   * only, 24 hours after they were made. The receiver has none. */
  expiresAt?: Date;
  /**
   * A new random token (newVersion) on every write; swapAccount compares it.
   */
  version: string;
}

/** A refresh token (D95): only the SHA-256 of the cookie's value is kept. */
// Stored as a hash: if the database leaks, the raw token is not exposed.
export interface RefreshToken {
  hash: string;
  email: string;
  expiresAt: Date;
}

/**
 * A transfer, stored once with a positive amount; the account view signs it.
 */
export interface Transfer {
  id: string;
  fromEmail: string;
  toEmail: string;
  /** Integer agorot, more than 0 (D4). */
  amountAgorot: number;
  createdAt: Date;
  /** A demo sender's expiresAt (D125): the TTL index deletes the transfer
   * with its account. Absent when a real account sent it. */
  expiresAt?: Date;
}

/** One saved turn (D142), its text masked (mask.ts). */
export interface ChatTurn {
  id: string; // made by the server; a vote names an answer by it (D145)
  role: 'user' | 'assistant';
  content: string;
  /** Answers only: what kind of answer it is (D138), or the assistant's
   * card (`confirm`, D173). */
  kind?: SavedKind;
  /** Answers only: what the message or confirmation did to a transfer
   * card (D173, D177), built by our code. */
  transfer?: CardOutcome;
  /** Answers only: the Langfuse trace (D145), absent when tracing was off. */
  traceId?: string;
  /** On a refused question and its answer: neither is sent in a later
   * request to the model (D147). */
  refused?: true;
  /** Answers only: the owner's thumbs up or down (D145, D160). */
  vote?: Vote;
  at: Date;
}

/** A vote on an answer. `firstAt` is the first vote's time, kept when the
 * vote changes: Langfuse overwrites a score only with the same id and
 * timestamp (D160). */
export interface Vote {
  value: 'up' | 'down';
  firstAt: Date;
}

/** One owner's chat (D142): turns oldest first, question then answer. */
export interface Chat {
  threadId: string; // made by the server
  /** `account:<email>`, or `visitor:<SHA-256 of the cookie>`. */
  owner: string;
  turns: ChatTurn[];
  expiresAt: Date;
}

/** What a saved answer can be: a reply's kind, or `confirm`, the
 * assistant's transfer card, which only our code makes (D173). */
export const SAVED_KINDS = [...REPLY_KINDS, 'confirm'] as const;
export type SavedKind = (typeof SAVED_KINDS)[number];

/** What happened to a transfer card (D173): the bank's result. */
export const CARD_STATUSES = ['sent', 'cancelled', 'expired', 'refused'] as const;
export interface CardOutcome {
  status: (typeof CARD_STATUSES)[number];
  code?: string; // with `refused` only: the transfer route's 422 code
}

/** A question and its answer, as they come in: the store masks both. */
export interface Exchange {
  question: string;
  answer: string;
  kind: SavedKind;
  transfer?: CardOutcome;
  traceId?: string;
  refused?: true; // marks both turns (D147)
  /** Used only if this starts a new chat; absent = the store makes one. */
  threadId?: string;
}

/** One account among the month's video callers (D201). */
export interface CallPlace {
  email: string;
  demo: boolean;
  at: Date; // its last call; the place ends a window later
}

/** What a call with support can be about (D207; the spec's CallTopic). */
export const CALL_TOPICS = ['transfer', 'account', 'assistant', 'other'] as const;
export type CallTopic = (typeof CALL_TOPICS)[number];

/** A customer's video call with support (D207-D211), its secrets hashed. */
export interface CallRecord {
  callId: string;
  email: string; // the customer
  topic: CallTopic;
  room: string; // a new random name for each call (D211)
  linkHash: string; // SHA-256 of the mailed link's code
  browserHash?: string; // of support's cookie; absent until they join
  /** At most one per customer: the call they get back into. An older one
   * is kept, not current, so that support can still hang up. */
  current: boolean;
  mailed: boolean; // false while its mail is being sent
  createdAt: Date;
  endsAt: Date; // no join from here on
  expiresAt: Date; // no hang-up either: deleted
}

/** The rules for call places: how many, and since when a call counts. */
export interface CallPlaces {
  since: Date;
  demo: number; // places demo accounts may hold
  site: number; // places all accounts may hold together
}

// The contract the store must follow. Every
// method returns a Promise because a real database call takes time.
// `interface` lists method signatures only; the code lives in mongo/store.ts.
/** What `transfer` did: moved the money ('done'), refused it, or, for an
 * `idempotencyKey` already used by this sender (D64), returned that first
 * transfer (`replayed`) or refused a different body. */
export type TransferOutcome =
  | 'done'
  | 'RECEIVER_NOT_FOUND'
  | 'INSUFFICIENT_FUNDS'
  | 'IDEMPOTENCY_KEY_REUSED'
  | { replayed: Transfer };

export interface Store {
  // `Account | undefined` = the account, or nothing if there is none.
  // `Promise<...>` = a value that arrives later (`await` waits for it).
  getAccount(email: string): Promise<Account | undefined>;
  /** Writes `next` (or deletes, when `next` is undefined) only if the stored
   * account is still `expected`: the same version, or both absent.
   * Returns false, and changes nothing, when another write came first.
   * With `token`, stores it in the same transaction as the write: both
   * commit, or neither does (verify, D101). */
  // `Promise<boolean>` = later, a true (written) or false (someone was first).
  swapAccount(
    email: string,
    expected: Account | undefined,
    next: Account | undefined,
    token?: RefreshToken,
  ): Promise<boolean>;
  /** Records one login attempt for `key` (D10) and returns its id. */
  addAttempt(key: string, at: Date, expiresAt: Date): Promise<string>;
  /** The times of `key`'s attempts after `since`, oldest first. */
  attemptsSince(key: string, since: Date): Promise<Date[]>;
  /** Removes the attempt `addAttempt` returned this id for. */
  removeAttempt(id: string): Promise<void>;
  // `Promise<void>` = later, with nothing returned.
  putRefreshToken(token: RefreshToken): Promise<void>;
  /** Removes the token and returns it, in one step, so it works once (D32). */
  takeRefreshToken(hash: string): Promise<RefreshToken | undefined>;
  /**
   * The `limit` newest transfers that `email` sent or received, newest first.
   */
  // `Transfer[]` = an array of Transfer objects.
  recentTransfers(email: string, limit: number): Promise<Transfer[]>;
  /** In one step: refuses an unverified or unknown receiver or a low
   * balance, else moves the money and records `transfer` (and the key,
   * kept 24 hours, D64). */
  // The return type is a union of three exact strings, so callers must handle
  // each outcome.
  // `'done' | 'RECEIVER_NOT_FOUND' | ...` = one of three exact words.
  transfer(
    transfer: Transfer,
    idempotencyKey?: string,
  ): Promise<TransferOutcome>;
  /** The transfer `fromEmail` made under `idempotencyKey` (D64), or
   * undefined: none, or the key's 24 hours ended and MongoDB deleted it. */
  transferByKey(
    fromEmail: string,
    idempotencyKey: string,
  ): Promise<Transfer | undefined>;
  /** In one update: gives `caller` a place among the site's callers, or
   * renews the one it has, unless the places are full (D201). Undefined =
   * it has a place; else nothing changed for it, and the callers who hold
   * the places now are returned. */
  takeCallPlace(
    caller: CallPlace,
    places: CallPlaces,
  ): Promise<CallPlace[] | undefined>;
  /** The customer's current call, whether it has ended or not. */
  currentCall(email: string): Promise<CallRecord | undefined>;
  /** Saves a new current call. False = the customer has one already. */
  putCall(call: CallRecord): Promise<boolean>;
  /** Makes room for a new call: a current one that ended, or was unsent
   * since `unsentSince`, is deleted, or, when support had joined it, kept
   * as not current. A call still open is left alone. */
  retireCall(email: string, now: Date, unsentSince: Date): Promise<void>;
  /** False = no such call. */
  markCallMailed(callId: string): Promise<boolean>;
  /** Deletes the call if its mail was never sent and nobody joined. */
  dropUnsentCall(callId: string): Promise<void>;
  /** False = it was gone already. */
  removeCall(callId: string): Promise<boolean>;
  callById(callId: string): Promise<CallRecord | undefined>;
  /** The call with this link, until it `expiresAt`. */
  callByLink(linkHash: string, now: Date): Promise<CallRecord | undefined>;
  /** Whether this browser joined a call that has not expired. */
  browserHasCall(browserHash: string, now: Date): Promise<boolean>;
  /** In one update: ties a link nobody has used to `browserHash` and moves
   * its ends. False = used already, ended or unknown; nothing changed. */
  claimCall(
    linkHash: string,
    browserHash: string,
    now: Date,
    ends: Pick<CallRecord, 'endsAt' | 'expiresAt'>,
  ): Promise<boolean>;
  /** `owner`'s chat, or undefined when there is none or it has expired. */
  getChat(owner: string, now: Date): Promise<Chat | undefined>;
  /** The thread id of `owner`'s live chat, made with an empty chat ending
   * at `expiresAt` when there is none, in one step: two first messages at
   * once get the same id, so one run's lock refuses the other (D174). */
  chatThread(owner: string, now: Date, expiresAt: Date): Promise<string>;
  /** In one update: adds a question and its answer, masked, to `owner`'s
   * chat (a new one when there is none, or it has expired), keeps the
   * newest 20 turns, and moves its end to `expiresAt` if that is later
   * (it must be after `now`, or this throws).
   * Returns the saved answer. */
  addToChat(
    owner: string,
    exchange: Exchange,
    now: Date,
    expiresAt: Date,
  ): Promise<ChatTurn>;
  /** In one update: sets the vote on the answer `answerId` of `owner`'s
   * live chat, if that turn is an answer with a trace, keeping the first
   * vote's time. Returns the trace id and that time, or undefined when no
   * such answer exists (D145, D160). */
  setVote(
    owner: string,
    answerId: string,
    value: Vote['value'],
    now: Date,
  ): Promise<{ traceId: string; firstAt: Date } | undefined>;
}
