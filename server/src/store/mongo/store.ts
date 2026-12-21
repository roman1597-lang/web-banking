// The MongoDB store (phase 3, D100): the one `Store` the app uses, so
// services and routes do not know which database sits behind it.

import type { Connection } from 'mongoose';
import type { Account, Store } from '../store';
import { accountModel } from './account-model';
import { mongoCallInvites } from './call-invites';
import { mongoCallPlaces } from './call-places';
import { mongoChats } from './chat';
import {
  isDuplicateKey,
  otherModels,
  toTransfer,
  type TransferDoc,
} from './models';
import { mongoTransfer } from './transfer';


/** A store on `connection`; resolves once its indexes exist. */
export async function createMongoStore(connection: Connection): Promise<Store> {
  const accounts = await accountModel(connection);
  const { transfers, refreshTokens, loginAttempts, idempotencyKeys } =
    await otherModels(connection);
  const chats = await mongoChats(connection);
  const callPlaces = await mongoCallPlaces(connection);
  const callInvites = await mongoCallInvites(connection);

  return {
    async getAccount(email) {
      // `lean()` = a plain object, not a Mongoose document; `{ _id: 0 }`
      // leaves out the database id, which the Account type does not have.
      const found = await accounts
        .findOne({ email }, { _id: 0 })
        .lean<Account>();
      // `?? undefined` turns the driver's `null` (not found) into the
      // interface's `undefined`.
      return found ?? undefined;
    },

    // Compare-and-set (D66): every write filters on the version the caller
    // read, so a write that lost a race matches nothing and returns false.
    async swapAccount(email, expected, next, token) {
      if (token) {
        if (!expected || !next)
          throw new Error('swapAccount: a token goes with a replace only');
        // Verify (D101): the verified account and its refresh token commit
        // together. A failed token write aborts the account write too, so
        // no verified account is left behind a 500.
        return connection.transaction(async (session) => {
          const swapped = await accounts.replaceOne(
            { email, version: expected.version },
            next,
            { runValidators: true, session },
          );
          if (swapped.matchedCount !== 1) return false;
          await refreshTokens.create([token], { session });
          return true;
        });
      }
      if (!expected) {
        // Expected absent, stays absent: true only if it really is absent.
        if (!next) return (await accounts.exists({ email })) === null;
        try {
          // `create` runs the schema's validators. A concurrent sign-up of
          // the same email loses here, at the unique index.
          await accounts.create(next);
          return true;
        } catch (error) {
          if (isDuplicateKey(error)) return false;
          throw error;
        }
      }
      const filter = { email, version: expected.version };
      if (!next) return (await accounts.deleteOne(filter)).deletedCount === 1;
      // `replaceOne` swaps the whole document in one atomic step.
      // `runValidators` = check the new document too (off by default).
      const result = await accounts.replaceOne(filter, next, {
        runValidators: true,
      });
      return result.matchedCount === 1;
    },

    async addAttempt(key, at, expiresAt) {
      const doc = await loginAttempts.create({ key, at, expiresAt });
      return doc._id.toHexString();
    },

    async attemptsSince(key, since) {
      // `$gt` = strictly after: an attempt exactly one window old is out.
      const docs = await loginAttempts
        .find({ key, at: { $gt: since } }, { at: 1, _id: 0 })
        .sort({ at: 1 })
        .lean();
      return docs.map((d) => d.at);
    },

    async removeAttempt(id) {
      await loginAttempts.deleteOne({ _id: id });
    },

    async putRefreshToken(token) {
      await refreshTokens.create(token);
    },

    // `findOneAndDelete` finds and removes in one atomic step, so two
    // requests with the same token cannot both get it (D32: it works once).
    async takeRefreshToken(hash) {
      const found = await refreshTokens
        .findOneAndDelete({ hash }, { projection: { _id: 0 } })
        .lean();
      return found ?? undefined;
    },

    async recentTransfers(email, limit) {
      // `$or` = sent or received. `_id` breaks ties between transfers made
      // in the same millisecond: an ObjectId grows with time.
      const docs = await transfers
        .find({ $or: [{ fromEmail: email }, { toEmail: email }] })
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit)
        .lean<TransferDoc[]>();
      return docs.map(toTransfer);
    },

    transfer: mongoTransfer(connection, accounts, transfers, idempotencyKeys),
    async transferById(id) {
      // Mongoose's own check also takes any 12 characters as an id, so the
      // shape we send out, 24 hex digits, is checked here.
      if (!/^[0-9a-f]{24}$/.test(id)) return undefined;
      const doc = await transfers.findById(id).lean<TransferDoc>();
      return doc ? toTransfer(doc) : undefined;
    },
    async transferByKey(fromEmail, key) {
      const used = await idempotencyKeys.findOne({ fromEmail, key }).lean();
      if (!used) return undefined;
      const doc = await transfers.findById(used.transferId).lean();
      return doc ? toTransfer(doc) : undefined;
    },

    ...callPlaces, // takeCallPlace (call-places.ts)
    ...callInvites, // the mailed links (call-invites.ts)
    ...chats, // getChat, chatThread, addToChat and setVote (chat.ts)
  };
}
