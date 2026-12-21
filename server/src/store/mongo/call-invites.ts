// The `callinvites` collection (docs/db-schema.yaml, DbCallInvite; D205):
// the mailed links to demo calls. And `callmails` (DbCallMail; D202): who
// was mailed about in the last hour. With the store's methods for both.

import { type Connection, Schema } from 'mongoose';
import type { CallInvite, Store } from '../store';
import { isDuplicateKey } from './models';

const inviteSchema = new Schema<CallInvite>(
  {
    hash: { type: String, required: true, unique: true },
    transactionId: { type: String, required: true },
    browserHash: { type: String },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, strict: 'throw' },
);
// TTL cleanup only: it can run late, so both queries check the date too.
inviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

interface CallMail {
  email: string; // the calling account
  expiresAt: Date;
}

const mailSchema = new Schema<CallMail>(
  {
    // One document per account: the index refuses a second, even in a race.
    email: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, strict: 'throw' },
);
mailSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

type Methods =
  | 'putCallInvite'
  | 'getCallInvite'
  | 'claimCallInvite'
  | 'claimCallMail'
  | 'releaseCallMail';

/** The store's methods for mailed links and their mails. */
export async function mongoCallInvites(
  connection: Connection,
): Promise<Pick<Store, Methods>> {
  const invites = connection.model<CallInvite>(
    'CallInvite',
    inviteSchema,
    'callinvites',
  );
  const mails = connection.model<CallMail>('CallMail', mailSchema, 'callmails');
  await Promise.all([invites.init(), mails.init()]);

  return {
    async putCallInvite(invite) {
      await invites.create(invite);
    },

    async getCallInvite(hash, now) {
      // `$gt` = strictly after: at its end exactly, a link is over.
      const found = await invites
        .findOne({ hash, expiresAt: { $gt: now } }, { _id: 0 })
        .lean<CallInvite>();
      return found ?? undefined;
    },

    async claimCallInvite(hash, browserHash, now, expiresAt) {
      // One update that also checks no browser has it yet: of two first
      // joins at once, the second matches nothing.
      const result = await invites.updateOne(
        { hash, expiresAt: { $gt: now }, browserHash: { $exists: false } },
        { $set: { browserHash, expiresAt } },
      );
      return result.modifiedCount === 1;
    },

    async claimCallMail(email, now, until) {
      try {
        // Takes over an ended document, or creates one. A live one doesn't
        // match, so the upsert tries to create a second, and the unique
        // index refuses it: of two claims at once, exactly one passes.
        await mails.updateOne(
          { email, expiresAt: { $lte: now } },
          { $set: { expiresAt: until } },
          { upsert: true },
        );
        return true;
      } catch (error) {
        if (isDuplicateKey(error)) return false;
        throw error;
      }
    },

    async releaseCallMail(email, until) {
      await mails.deleteOne({ email, expiresAt: until });
    },
  };
}
