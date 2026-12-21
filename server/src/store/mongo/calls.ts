// The `calls` collection (docs/db-schema.yaml, DbCall; D207-D211): the
// video calls with support, and the store's methods for them.

import { type Connection, Schema } from 'mongoose';
import { type CallRecord, CALL_TOPICS, type Store } from '../store';
import { isDuplicateKey } from './models';

const callSchema = new Schema<CallRecord>(
  {
    callId: { type: String, required: true, unique: true },
    email: { type: String, required: true },
    topic: { type: String, enum: CALL_TOPICS, required: true },
    room: { type: String, required: true },
    linkHash: { type: String, required: true, unique: true },
    browserHash: { type: String },
    current: { type: Boolean, required: true },
    mailed: { type: Boolean, required: true },
    createdAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, strict: 'throw' },
);
// One current call per customer, held by the index even in a race. Partial:
// an older call, kept for its hang-up, is not `current` and not in it.
callSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { current: true } },
);
callSchema.index({ browserHash: 1 }, { sparse: true });
// TTL cleanup only: it can run late, so the queries check the date too.
callSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

type Methods =
  | 'currentCall'
  | 'putCall'
  | 'retireCall'
  | 'markCallMailed'
  | 'dropUnsentCall'
  | 'removeCall'
  | 'callById'
  | 'callByLink'
  | 'browserHasCall'
  | 'claimCall';

/** The store's methods for calls. */
export async function mongoCalls(
  connection: Connection,
): Promise<Pick<Store, Methods>> {
  const calls = connection.model<CallRecord>('Call', callSchema, 'calls');
  await calls.init();

  const one = async (filter: Record<string, unknown>) =>
    (await calls.findOne(filter, { _id: 0 }).lean<CallRecord>()) ?? undefined;

  return {
    currentCall: (email) => one({ email, current: true }),

    async putCall(call) {
      try {
        await calls.create(call);
        return true;
      } catch (error) {
        // `keyPattern` = the index that refused. Only the one on `email`
        // means that the customer has a current call.
        if (isDuplicateKey(error) && error.keyPattern?.email) return false;
        throw error;
      }
    },

    async retireCall(email, now, unsentSince) {
      // Each filter holds the whole condition, so a call that support joins
      // meanwhile, or whose mail goes out, no longer matches.
      const unjoined = { email, current: true, browserHash: { $exists: false } };
      await calls.deleteOne({
        ...unjoined,
        $or: [
          { endsAt: { $lte: now } },
          { mailed: false, createdAt: { $lte: unsentSince } },
        ],
      });
      await calls.updateOne(
        { email, current: true, browserHash: { $exists: true }, endsAt: { $lte: now } },
        { $set: { current: false } },
      );
    },

    async markCallMailed(callId) {
      const result = await calls.updateOne({ callId }, { $set: { mailed: true } });
      return result.matchedCount === 1;
    },

    async dropUnsentCall(callId) {
      // A join sets `mailed` too, so a joined call never matches.
      await calls.deleteOne({ callId, mailed: false });
    },

    async removeCall(callId) {
      return (await calls.deleteOne({ callId })).deletedCount === 1;
    },

    callById: (callId) => one({ callId }),

    // `$gt` = strictly after: at its end exactly, a call is gone.
    callByLink: (linkHash, now) => one({ linkHash, expiresAt: { $gt: now } }),

    async browserHasCall(browserHash, now) {
      const found = await calls.exists({ browserHash, expiresAt: { $gt: now } });
      return found !== null;
    },

    async claimCall(linkHash, browserHash, now, ends) {
      // One update that also checks no browser has it yet: of two first
      // joins at once, the second matches nothing. Somebody has the link,
      // so its mail went out, whatever `mailed` says so far.
      const result = await calls.updateOne(
        { linkHash, endsAt: { $gt: now }, browserHash: { $exists: false } },
        { $set: { browserHash, mailed: true, ...ends } },
      );
      return result.modifiedCount === 1;
    },
  };
}
