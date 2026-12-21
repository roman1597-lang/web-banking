// Send money by email (spec `createTransfer`, rows 5a-5c; D4, D10). The
// self check runs here; the store checks the receiver and the balance and
// moves the money in one step, so no await sits between the balance check
// and the debit. The 201 body is the sender's view: a negative amount.
// `randomBytes` = secure random bytes, used to make a transfer id.

// `import { X } from 'm'` = bring the name X out of module 'm'.
// `Types` holds Mongoose's helper types; we use `Types.ObjectId` for ids.
import { Types } from 'mongoose';
// `import type` = import a name used only as a type. It vanishes when the
// code is compiled to JavaScript. `Deps` = the bundle of tools (store,
// clock) that the app hands to each service.
import type { Deps } from '../app';
// `ApiError` = our error class: an HTTP status, a code and a message.
import { ApiError } from '../errors';
// `Transfer` = the shape of one transfer record, defined by the store.
import type { Transfer } from '../store/store';
// The spec's `Transaction` shape, the one the socket event carries.
import type { TransactionView } from '../sockets';
import { DEMO_RECEIVER, hasEnded } from './demo';

// The input shape: the receiver and the amount.
// `export` = other files may import this. `interface` = a type that only
// describes the shape of an object; it makes no code at run time.
export interface TransferInput {
  // `: string` = a type annotation: this field must hold text.
  toEmail: string;
  // `: number` = a numeric field. TypeScript has no separate integer type.
  amountAgorot: number; // integer agorot (D4): 1050 = 10.50 shekels
}

// A lookup table from error code to user message. `as const` keeps the keys
// as exact types, so `refused[result]` below is type-checked.
// The keys are the two refusal codes the store can return.
// `const` = a name that cannot be pointed at another value later.
const refused = {
  // key: the code the store returns. Value: the text shown to the user.
  INSUFFICIENT_FUNDS: 'The amount is more than your balance.',
  RECEIVER_NOT_FOUND: 'No verified account has that email.',
  IDEMPOTENCY_KEY_REUSED:
    'This Idempotency-Key was already used for another transfer.',
  // `as const` closes the object: read-only, and the values are exact text.
} as const;

/** What sending money uses of the app's parts. The assistant's transfer
 * calls `sendMoney` too, and has only these (assistant/transfer.ts). */
export type MoneyDeps = Pick<Deps, 'store' | 'clock'> & {
  notifier: Pick<Deps['notifier'], 'transferReceived'>; // no other push
};

// Sends the money. Returns the sender's view of the transfer.
// No return type is written: TypeScript infers it from the `return` below.
// `async` = the function returns a Promise and may use `await` inside.
export async function sendMoney(
  // `deps: MoneyDeps` = a parameter named deps, whose type is MoneyDeps.
  deps: MoneyDeps,
  // The signed-in user's email, taken from the login (not from the body).
  fromEmail: string,
  // The request data: who gets the money and how much.
  input: TransferInput,
  // The optional Idempotency-Key header (D64).
  idempotencyKey?: string,
) {
  // 422 = "Unprocessable": the request is well-formed but not allowed.
  // Sending money to yourself is refused here, before the store is called.
  // `===` = strict equal: same value and same type, no silent conversion.
  if (input.toEmail === fromEmail) {
    // `throw` stops the function; the Express error handler catches it.
    // `new ApiError(...)` builds the error object.
    throw new ApiError(
      // the HTTP status code
      422,
      // a short machine-readable code the client can test for
      'SELF_TRANSFER',
      // the text a person reads
      'You cannot send money to yourself.',
    );
  }
  const sender = await deps.store.getAccount(fromEmail);
  // A demo account MongoDB already deleted (D125) can still hold an
  // access cookie for up to 15 minutes: treat it as logged out, not as a
  // 500 from the store's "the login proved the sender exists" check. (A
  // deletion between this read and the store's debit still gives that
  // 500: a window of milliseconds at the 24-hour mark, accepted.)
  // An ended demo still on disk, since MongoDB's cleanup runs about a
  // minute late, is refused the same way (WB-164). Only a request already
  // past this line at the 24-hour mark can still move its money.
  // One reading of the clock serves this check, the receiver's and
  // `createdAt` below.
  const now = deps.clock.now();
  if (!sender?.verified || hasEnded(sender, now)) {
    throw new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.');
  }
  // D125: a demo account sends only to demo accounts. The `demo` flag is
  // set when an account is made and never changes. A receiver that ends or
  // is deleted after this read gets the store's 422 instead (RECEIVER_NOT_
  // FOUND): no money moves either way. Any other email, real or unknown,
  // gets the same 422, so a visitor learns nothing about who has an account.
  // An ended demo counts as gone here too (WB-164). For a real sender the
  // store refuses an ended receiver, inside its transaction.
  if (sender.demo) {
    const receiver = await deps.store.getAccount(input.toEmail);
    if (!receiver?.demo || hasEnded(receiver, now)) {
      throw new ApiError(
        422,
        'DEMO_RECEIVER_ONLY',
        `A demo account can send only to a demo account, such as ${DEMO_RECEIVER}.`,
      );
    }
  }
  // Build the record. Typed as `Transfer`, so the compiler checks every field.
  const transfer: Transfer = {
    // the shape of a MongoDB ObjectId (phase 3)
    // 12 random bytes shown as 24 hex letters.
    // `new Types.ObjectId()` makes a fresh id; `.toHexString()` turns it
    // into text.
    id: new Types.ObjectId().toHexString(),
    // Shorthand for `fromEmail: fromEmail` (key and variable share a name).
    fromEmail,
    // Copy the receiver's email from the input.
    toEmail: input.toEmail,
    // Copy the amount; it is already whole agorot.
    amountAgorot: input.amountAgorot,
    // `createdAt` = the time now, from our clock.
    // It comes from `deps.clock`, not `new Date()`, so a test can fake time.
    createdAt: now,
    // D125: a demo sender's transfers are deleted with it.
    ...(sender.expiresAt && { expiresAt: sender.expiresAt }),
  };
  // The store does the check-and-move in one step. It answers 'done' or a
  // refusal code.
  // `await` = wait for the Promise to finish, then give its value.
  const result = await deps.store.transfer(transfer, idempotencyKey);
  // D64: a repeated key returns the first transfer, in the same view.
  // `typeof result === 'object'` = the replay case, the only non-text one.
  if (typeof result === 'object') return senderView(result.replayed);
  // Here `result` is narrowed to the two refusal strings, so it is a valid key
  // of `refused` (as the error code and as the message lookup).
  // `!==` = not equal: anything except 'done' is a refusal.
  // `refused[result]` = look up the message for that code.
  if (result !== 'done') throw new ApiError(422, result, refused[result]);
  // Here the store's transaction has committed: the money moved for good.
  // Only now, and only for a new transfer (a replay returned above, a
  // refusal threw), each party's tabs hear of it (D131, D132).
  notifyBoth(deps, transfer);
  return senderView(transfer);
}

/** Pushes `transfer:received` to both parties, each in its own view. */
function notifyBoth(deps: MoneyDeps, transfer: Transfer): void {
  // The receiver: +amount, from the sender.
  push(deps, transfer.toEmail, {
    ...senderView(transfer),
    amountAgorot: transfer.amountAgorot,
    counterpartyEmail: transfer.fromEmail,
  });
  // The sender's tabs: the 201 body itself, -amount to the receiver.
  push(deps, transfer.fromEmail, senderView(transfer));
}

/** One push. The notice is extra: the money already moved, and the next
 * connect reloads the account (D134). So a failed push is logged and the
 * 201 still goes out; each push has its own try, so one party's failure
 * never costs the other its notice. */
function push(deps: MoneyDeps, email: string, view: TransactionView): void {
  try {
    deps.notifier.transferReceived(email, view);
  } catch (error) {
    // The error's name only: no email or amount in a server log.
    const name = error instanceof Error ? error.name : 'unknown error';
    console.error(`transfer:received not sent: ${name}`);
  }
}

/** The 201 body: the sender's view of `transfer`. */
// `: TransactionView` = the return shape is checked against the event's.
function senderView(transfer: Transfer): TransactionView {
  // The reply is the SENDER's view: the amount is negative.
  // `-` in front of the number flips its sign.
  // `return` hands this object back to the caller (the route).
  return {
    // The new transfer's id.
    id: transfer.id,
    // Negative: money left the sender's account.
    amountAgorot: -transfer.amountAgorot,
    // The other side of the transfer, from the sender's point of view.
    counterpartyEmail: transfer.toEmail,
    // `.toISOString()` gives text like "2026-11-19T10:00:00.000Z".
    createdAt: transfer.createdAt.toISOString(), // Date -> text for JSON
  };
}
