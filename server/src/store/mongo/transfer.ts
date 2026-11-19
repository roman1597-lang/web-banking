// One transfer = one MongoDB transaction (D15): the debit, the credit and
// the transfer record commit together or not at all.

import { type ClientSession, type Connection, type Model, Types } from 'mongoose';
import { newVersion, type Account, type Transfer } from '../store';
import type { TransferDoc } from './models';

type Outcome = 'done' | 'RECEIVER_NOT_FOUND' | 'INSUFFICIENT_FUNDS';

/** The store's `transfer` method, bound to its connection and models. */
export function mongoTransfer(
  connection: Connection,
  accounts: Model<Account>,
  transfers: Model<TransferDoc>,
) {
  return async (t: Transfer): Promise<Outcome> => {
    if (t.fromEmail === t.toEmail)
      throw new Error('transfer: the sender is the receiver');
    // D4 again at the last line of defence: whole agorot, more than 0.
    if (!Number.isSafeInteger(t.amountAgorot) || t.amountAgorot <= 0)
      throw new Error('transfer: the amount is not whole agorot above 0');
    // `connection.transaction` runs the function inside a transaction
    // and commits at its end. On a write conflict with another transfer
    // it runs the whole function again (MongoDB's `withTransaction`).
    return connection.transaction((session) => moveMoney(session, t));
  };

  async function moveMoney(
    session: ClientSession,
    t: Transfer,
  ): Promise<Outcome> {
    // Every call passes `{ session }` (Watch AI for: a write outside the
    // transaction). Without it the write would commit on its own.
    const receiver = await accounts
      .exists({ email: t.toEmail, verified: true })
      .session(session);
    if (!receiver) return 'RECEIVER_NOT_FOUND';
    // Check and debit in ONE update: the filter `$gte` only matches when
    // the balance covers the amount (Watch AI for: check-then-update).
    const debit = await accounts.updateOne(
      {
        email: t.fromEmail,
        verified: true,
        balanceAgorot: { $gte: t.amountAgorot },
      },
      { $inc: { balanceAgorot: -t.amountAgorot }, $set: { version: newVersion() } },
      { session },
    );
    if (debit.matchedCount === 0) {
      const sender = await accounts
        .exists({ email: t.fromEmail, verified: true })
        .session(session);
      if (!sender)
        throw new Error('transfer: the sender has no verified account');
      return 'INSUFFICIENT_FUNDS';
    }
    const credit = await accounts.updateOne(
      { email: t.toEmail, verified: true },
      { $inc: { balanceAgorot: t.amountAgorot }, $set: { version: newVersion() } },
      { session },
    );
    // A throw aborts the transaction: the debit above is undone too.
    if (credit.matchedCount === 0)
      throw new Error('transfer: the receiver vanished mid-transfer');
    // `create([doc], { session })`: the array form is the one that takes
    // a session.
    await transfers.create(
      [
        {
          _id: new Types.ObjectId(t.id),
          fromEmail: t.fromEmail,
          toEmail: t.toEmail,
          amountAgorot: t.amountAgorot,
          createdAt: t.createdAt,
        },
      ],
      { session },
    );
    return 'done';
  }
}
