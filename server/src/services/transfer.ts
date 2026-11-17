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
  amountAgorot: number;
}

const refused = {
  INSUFFICIENT_FUNDS: 'The amount is more than your balance.',
  RECEIVER_NOT_FOUND: 'No verified account has that email.',
} as const;

export async function sendMoney(deps: Deps, fromEmail: string, input: TransferInput) {
  if (input.toEmail === fromEmail) {
    throw new ApiError(422, 'SELF_TRANSFER', 'You cannot send money to yourself.');
  }
  const transfer: Transfer = {
    id: randomBytes(12).toString('hex'), // the shape of a MongoDB ObjectId (phase 3)
    fromEmail,
    toEmail: input.toEmail,
    amountAgorot: input.amountAgorot,
    createdAt: deps.clock.now(),
  };
  const result = await deps.store.transfer(transfer);
  if (result !== 'done') throw new ApiError(422, result, refused[result]);
  return {
    id: transfer.id,
    amountAgorot: -transfer.amountAgorot,
    counterpartyEmail: transfer.toEmail,
    createdAt: transfer.createdAt.toISOString(),
  };
}
