// Send money by email (spec `createTransfer`, rows 5a-5c; D4, D10). The
// self check runs here; the store checks the receiver and the balance and
// moves the money in one step, so no await sits between the balance check
// and the debit. The 201 body is the sender's view: a negative amount.
import { randomBytes } from 'node:crypto';
import type { Deps } from '../app';
import { ApiError } from '../errors';
import type { Transfer } from '../store/store';

export interface TransferInput {
  toEmail: string;
  amountAgorot: number; // integer agorot (D4): 1050 = 10.50 shekels
}

// A lookup table from error code to user message. `as const` keeps the keys
// as exact types, so `refused[result]` below is type-checked.
const refused = {
  INSUFFICIENT_FUNDS: 'The amount is more than your balance.',
  RECEIVER_NOT_FOUND: 'No verified account has that email.',
} as const;

export async function sendMoney(deps: Deps, fromEmail: string, input: TransferInput) {
  // 422 = "Unprocessable": the request is well-formed but not allowed.
  if (input.toEmail === fromEmail) {
    throw new ApiError(422, 'SELF_TRANSFER', 'You cannot send money to yourself.');
  }
  // Build the record. Typed as `Transfer`, so the compiler checks every field.
  const transfer: Transfer = {
    id: randomBytes(12).toString('hex'), // the shape of a MongoDB ObjectId (phase 3)
    fromEmail,
    toEmail: input.toEmail,
    amountAgorot: input.amountAgorot,
    createdAt: deps.clock.now(),
  };
  // The store does the check-and-move in one step. It answers 'done' or a
  // refusal code.
  const result = await deps.store.transfer(transfer);
  // Here `result` is narrowed to the two refusal strings, so it is a valid key
  // of `refused` (as the error code and as the message lookup).
  if (result !== 'done') throw new ApiError(422, result, refused[result]);
  // The reply is the SENDER's view: the amount is negative.
  return {
    id: transfer.id,
    amountAgorot: -transfer.amountAgorot,
    counterpartyEmail: transfer.toEmail,
    createdAt: transfer.createdAt.toISOString(), // Date -> text for JSON
  };
}
