// The Mongoose models of the `transfers`, `refreshtokens`, `idempotencykeys`
// and `loginattempts` collections (docs/db-schema.yaml). The accounts model
// lives in account-model.ts.

// `mongo` = the MongoDB driver that Mongoose wraps; its error class tells
// a duplicate-key refusal apart from a real failure.
import { type Connection, type Model, mongo, Schema, Types } from 'mongoose';
import { MIN_TRANSFER_AGOROT } from '../../limits';
import type { Transfer } from '../store';

/** 11000 = MongoDB's "duplicate key" error code: a unique index refused
 * the write. */
export function isDuplicateKey(
  error: unknown,
): error is mongo.MongoServerError {
  return error instanceof mongo.MongoServerError && error.code === 11000;
}

/** A stored transfer in the interface's shape: `_id` becomes `id`. */
export function toTransfer(doc: TransferDoc): Transfer {
  const { _id, ...rest } = doc;
  return { id: _id.toHexString(), ...rest };
}

/** A transfer as stored: `_id` is the API's `Transaction.id` (D15). */
export interface TransferDoc {
  _id: Types.ObjectId;
  fromEmail: string;
  toEmail: string;
  amountAgorot: number;
  createdAt: Date;
  expiresAt?: Date; // D125: a demo sender's end
}

/** A refresh token as stored: the SHA-256 of the cookie, never the cookie. */
export interface RefreshTokenDoc {
  hash: string;
  email: string;
  expiresAt: Date;
}

const transferSchema = new Schema<TransferDoc>(
  {
    _id: { type: Schema.Types.ObjectId, required: true },
    fromEmail: { type: String, required: true },
    toEmail: { type: String, required: true },
    // D4: whole agorot, more than 0 (Watch AI for: an unchecked `Number`).
    amountAgorot: {
      type: Number,
      required: true,
      min: MIN_TRANSFER_AGOROT,
      validate: { validator: Number.isSafeInteger },
    },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date }, // D125: demo senders only
  },
  { versionKey: false, strict: 'throw' },
);
// The two halves of the "last 10" query: sent and received, newest first.
transferSchema.index({ fromEmail: 1, createdAt: -1 });
transferSchema.index({ toEmail: 1, createdAt: -1 });
// TTL index (D125): a demo account's transfers go when it goes. A real
// sender's transfer has no `expiresAt`, so it stays.
transferSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const refreshTokenSchema = new Schema<RefreshTokenDoc>(
  {
    hash: { type: String, required: true, unique: true },
    email: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, strict: 'throw' },
);
// TTL index (D101): MongoDB deletes a token some time after `expiresAt`.
// Cleanup only: the deletion can lag, so tokens.ts still checks the date.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** How long a used Idempotency-Key answers for its transfer (D64). One
 * number for the TTL index and the lookup, so the two cannot drift. */
export const KEY_KEPT_SECONDS = 86_400; // 24 hours

/** A used Idempotency-Key (D64): which transfer it made, kept 24 hours. */
export interface IdempotencyKeyDoc {
  fromEmail: string;
  key: string;
  transferId: Types.ObjectId;
  createdAt: Date;
}

const idempotencyKeySchema = new Schema<IdempotencyKeyDoc>(
  {
    fromEmail: { type: String, required: true },
    key: { type: String, required: true },
    transferId: { type: Schema.Types.ObjectId, required: true },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false, strict: 'throw' },
);
// One key per sender; two requests with the same key cannot both commit.
idempotencyKeySchema.index({ fromEmail: 1, key: 1 }, { unique: true });
// The TTL monitor deletes a key 24 hours after its transfer (D64). Like the
// refresh tokens' index, the deletion can lag (about once a minute), so
// transfer.ts still checks the age.
idempotencyKeySchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: KEY_KEPT_SECONDS },
);

/** One counted login failure (DbLoginAttempt); `key` = email: or ip:. */
export interface LoginAttemptDoc {
  key: string;
  at: Date;
  expiresAt: Date;
}

const loginAttemptSchema = new Schema<LoginAttemptDoc>(
  {
    key: { type: String, required: true },
    at: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, strict: 'throw' },
);
// The count inside the window reads `key` and `at` from this index alone.
loginAttemptSchema.index({ key: 1, at: 1 });
// TTL cleanup only (D101): the limiter counts by `at`, never trusts this.
loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export interface Models {
  transfers: Model<TransferDoc>;
  refreshTokens: Model<RefreshTokenDoc>;
  loginAttempts: Model<LoginAttemptDoc>;
  idempotencyKeys: Model<IdempotencyKeyDoc>;
}

/** The four models on `connection`; resolves once their indexes exist. */
export async function otherModels(connection: Connection): Promise<Models> {
  const transfers = connection.model('Transfer', transferSchema, 'transfers');
  const refreshTokens = connection.model(
    'RefreshToken',
    refreshTokenSchema,
    'refreshtokens',
  );
  const loginAttempts = connection.model(
    'LoginAttempt',
    loginAttemptSchema,
    'loginattempts',
  );
  const idempotencyKeys = connection.model(
    'IdempotencyKey',
    idempotencyKeySchema,
    'idempotencykeys',
  );
  await Promise.all(
    [transfers, refreshTokens, loginAttempts, idempotencyKeys].map((m) =>
      m.init(),
    ),
  );
  return { transfers, refreshTokens, loginAttempts, idempotencyKeys };
}
