// One transfer = one MongoDB transaction (D15): the debit, the credit and
// the transfer record commit together or not at all.

// `import { type X }` = X is used only as a type; `Types` is a real value.
// `ClientSession` = a MongoDB session (a transaction lives inside one).
// `Connection` = the open link to the database.
// `Model<T>` = Mongoose's handle for one collection of T documents.
import { type ClientSession, type Connection, type Model, Types } from 'mongoose';
// `newVersion` = makes a new version stamp; `Account` and `Transfer` are
// the record shapes.
import { newVersion, type Account, type Transfer } from '../store';
// `TransferDoc` = the shape of a transfer as stored in MongoDB.
import type { TransferDoc } from './models';

// A union type: a value of `Outcome` is exactly one of these three texts.
type Outcome = 'done' | 'RECEIVER_NOT_FOUND' | 'INSUFFICIENT_FUNDS';

/** The store's `transfer` method, bound to its connection and models. */
// A factory: you give it the database pieces, it gives back the function
// that does one transfer. The returned function remembers these arguments
// (a closure).
export function mongoTransfer(
  // The database connection; needed to start a transaction.
  connection: Connection,
  // The collection of accounts.
  accounts: Model<Account>,
  // The collection of transfer records.
  transfers: Model<TransferDoc>,
) {
  // Return an async arrow function: takes a transfer `t`, promises an
  // `Outcome`. (`(t) => ...` is a function without a name.)
  return async (t: Transfer): Promise<Outcome> => {
    // Sending to yourself is already refused in the service. If it gets
    // here, that is a bug, so we throw an ordinary Error.
    if (t.fromEmail === t.toEmail)
      throw new Error('transfer: the sender is the receiver');
    // D4 again at the last line of defence: whole agorot, more than 0.
    // `Number.isSafeInteger` = true for whole numbers that a float holds
    // exactly. `||` = "or". `!` = "not". `<=` = less than or equal.
    if (!Number.isSafeInteger(t.amountAgorot) || t.amountAgorot <= 0)
      throw new Error('transfer: the amount is not whole agorot above 0');
    // `connection.transaction` runs the function inside a transaction
    // and commits at its end. On a write conflict with another transfer
    // it runs the whole function again (MongoDB's `withTransaction`).
    // `(session) => moveMoney(session, t)` = a small function that gets
    // the session and passes it on, together with the transfer.
    return connection.transaction((session) => moveMoney(session, t));
  };

  // A function declared after the `return` above still works: function
  // declarations are "hoisted" (available in the whole enclosing function).
  // It sees `accounts` and `transfers` from the factory's arguments.
  async function moveMoney(
    // The transaction's session; every database call must carry it.
    session: ClientSession,
    // The transfer to perform.
    t: Transfer,
  ): Promise<Outcome> {
    // Every call passes `{ session }` (Watch AI for: a write outside the
    // transaction). Without it the write would commit on its own.
    // `accounts.exists(filter)` asks: is there a document matching this?
    // `.session(session)` puts the read inside the transaction.
    const receiver = await accounts
      // Filter: an account with the receiver's email, and verified.
      .exists({ email: t.toEmail, verified: true })
      .session(session);
    // `!receiver` = nothing found. Stop and report that outcome.
    if (!receiver) return 'RECEIVER_NOT_FOUND';
    // Check and debit in ONE update: the filter `$gte` only matches when
    // the balance covers the amount (Watch AI for: check-then-update).
    // `updateOne(filter, change, options)` changes the first match.
    const debit = await accounts.updateOne(
      // 1st argument, the filter: which account to change.
      {
        // The sender's account...
        email: t.fromEmail,
        // ...that is verified...
        verified: true,
        // ...and `$gte` = greater than or equal: balance >= amount.
        balanceAgorot: { $gte: t.amountAgorot },
      },
      // 2nd argument, the change. `$inc` adds a number (here a negative
      // one, so it subtracts). `$set` overwrites a field with a new value.
      { $inc: { balanceAgorot: -t.amountAgorot }, $set: { version: newVersion() } },
      // 3rd argument, the options: run inside the transaction.
      { session },
    );
    // `matchedCount` = how many documents the filter found. 0 = no change
    // was made, so either the sender is missing or the balance is too low.
    if (debit.matchedCount === 0) {
      // Find out which of the two it was: look for the sender alone.
      const sender = await accounts
        .exists({ email: t.fromEmail, verified: true })
        .session(session);
      // No sender account at all: a bug, because the login proved it exists.
      if (!sender)
        throw new Error('transfer: the sender has no verified account');
      // The sender exists, so the balance was too low.
      return 'INSUFFICIENT_FUNDS';
    }
    // Add the amount to the receiver's balance (positive `$inc`).
    const credit = await accounts.updateOne(
      // Filter: the receiver's verified account.
      { email: t.toEmail, verified: true },
      // Add the amount and stamp a new version.
      { $inc: { balanceAgorot: t.amountAgorot }, $set: { version: newVersion() } },
      // Inside the transaction.
      { session },
    );
    // A throw aborts the transaction: the debit above is undone too.
    // Here the receiver was found earlier but is gone now (a rare race).
    if (credit.matchedCount === 0)
      throw new Error('transfer: the receiver vanished mid-transfer');
    // `create([doc], { session })`: the array form is the one that takes
    // a session.
    // Save the transfer record as the third part of the same transaction.
    await transfers.create(
      // An array with one document.
      [
        {
          // MongoDB's id field is `_id`. We turn our hex text back into an
          // ObjectId.
          _id: new Types.ObjectId(t.id),
          // Who sent the money.
          fromEmail: t.fromEmail,
          // Who received it.
          toEmail: t.toEmail,
          // How much, in agorot.
          amountAgorot: t.amountAgorot,
          // When it happened.
          createdAt: t.createdAt,
        },
      ],
      // Inside the transaction.
      { session },
    );
    // All three writes passed; the transaction commits after this return.
    return 'done';
  }
}
