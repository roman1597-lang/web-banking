// The bank's side of the assistant's transfer (phase 9; D163, D64): how
// the graph pays, and how it asks whether a payment went through. The
// graph gets both as functions, so tests and the try command can give
// it another bank.

import type { Deps } from '../app';
import { ApiError } from '../errors';
import { sendMoney, type TransferInput } from '../services/transfer';

/** A tool result's body: what happened to the transfer, as data. */
export type Outcome =
  | {
      status:
        | 'sent'
        | 'cancelled'
        | 'expired'
        | 'invalid'
        | 'refused_mixed'
        | 'failed';
    }
  | { status: 'refused'; code: string };

/** Moves the money, at most once per `key` (D64). */
export type Pay = (
  fromEmail: string,
  input: TransferInput,
  key: string,
) => Promise<Outcome>;

/** Whether the bank holds this payment by `fromEmail` under `key` (D64):
 * the same receiver and amount, so a key reused for another transfer
 * (`POST /transfers` takes any key) does not count. */
export type Paid = (
  fromEmail: string,
  key: string,
  input: TransferInput,
) => Promise<boolean>;

/** Whether `toEmail` can receive money: asked before the card (D175),
 * so a transfer nobody can receive pauses for no yes. */
export type Receives = (toEmail: string) => Promise<boolean>;

/** The store's own receiver filter (`store/mongo/transfer.ts`), read
 * outside the payment: verified, and not a demo whose 24 hours are over
 * (WB-164). The payment checks again, since an account can end between
 * the card and the yes. */
export function bankReceives(deps: Pick<Deps, 'store' | 'clock'>): Receives {
  return async (toEmail) => {
    const account = await deps.store.getAccount(toEmail);
    if (!account?.verified) return false;
    const { expiresAt } = account;
    return !expiresAt || expiresAt.getTime() > deps.clock.now().getTime();
  };
}

/** The bank's own answer: the transfer recorded under the key. */
export function bankPaid(deps: Pick<Deps, 'store'>): Paid {
  return async (fromEmail, key, { toEmail, amountAgorot }) => {
    const done = await deps.store.transferByKey(fromEmail, key);
    return done?.toEmail === toEmail && done.amountAgorot === amountAgorot;
  };
}

/** The bank's payer: `sendMoney` itself, so its checks, the demo rule
 * (D125) and phase 7's notice come with it. */
export function bankPay(
  deps: Pick<Deps, 'store' | 'clock' | 'notifier'>,
): Pay {
  return async (fromEmail, input, key) => {
    try {
      await sendMoney(deps, fromEmail, input, key);
      return { status: 'sent' };
    } catch (error) {
      // What the bank refuses (422: not enough money, no such receiver)
      // goes to Claude as a code. Anything else fails the run (D169).
      if (!(error instanceof ApiError) || error.status !== 422) throw error;
      return { status: 'refused', code: error.code };
    }
  };
}
