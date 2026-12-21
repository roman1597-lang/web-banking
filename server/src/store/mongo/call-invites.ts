// The `callinvites` collection (docs/db-schema.yaml, DbCallInvite; D205):
// the mailed links to demo calls, and the store's methods for them.

import { type Connection, Schema } from 'mongoose';
import type { CallInvite, Store } from '../store';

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

/** The store's methods for mailed links. */
export async function mongoCallInvites(
  connection: Connection,
): Promise<Pick<Store, 'putCallInvite' | 'getCallInvite' | 'claimCallInvite'>> {
  const invites = connection.model<CallInvite>(
    'CallInvite',
    inviteSchema,
    'callinvites',
  );
  await invites.init();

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
  };
}
