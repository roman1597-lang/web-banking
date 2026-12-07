// The bank's side of the assistant's transfer (phase 9; D163, D64): how
// the graph pays, and how it asks whether a payment went through. The
// graph gets both as functions, so tests and the try command can give
// it another bank.

import type { Deps } from '../app';
import { ApiError } from '../errors';
import { hasEnded } from '../services/demo';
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

/** The bank's refusal code for this receiver, or null when the money
 * can go there: asked before the card (D175), so a transfer that cannot
 * happen pauses for no yes. */
export type ReceiverCheck = (
  fromEmail: string,
  toEmail: string,
) => Promise<string | null>;

/** `sendMoney`'s receiver checks, read outside the payment. A demo
 * sender's rule first (D125): every non-demo address, real or unknown,
 * gets the same code, so a visitor learns nothing about who has an
 * account. Then the store's filter: verified, and not an ended demo
 * (WB-164). A sender no longer logged in fails the run (401), as in
 * `sendMoney`. The payment checks again, since an account can end between
 * the card and the yes. */
export function bankReceiver(
  deps: Pick<Deps, 'store' | 'clock'>,
): ReceiverCheck {
  return async (fromEmail, toEmail) => {
    const now = deps.clock.now();
    const sender = await deps.store.getAccount(fromEmail);
    // `sendMoney`'s first check: a deleted demo's cookie lives up to 15
    // minutes, and read as a real sender it would tell who has an account.
    if (!sender?.verified || hasEnded(sender, now)) {
      throw new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.');
    }
    const receiver = await deps.store.getAccount(toEmail);
    const open = receiver !== undefined && !hasEnded(receiver, now);
    if (sender.demo) {
      return open && receiver?.demo ? null : 'DEMO_RECEIVER_ONLY';
    }
    return open && receiver?.verified ? null : 'RECEIVER_NOT_FOUND';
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
