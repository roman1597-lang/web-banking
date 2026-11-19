// The Mongoose models of the `transfers`, `refreshtokens` and
// `loginattempts` collections (docs/db-schema.yaml). The accounts model
// lives in account-model.ts.

import { type Connection, type Model, Schema, Types } from 'mongoose';

/** A transfer as stored: `_id` is the API's `Transaction.id` (D15). */
export interface TransferDoc {
  _id: Types.ObjectId;
  fromEmail: string;
  toEmail: string;
  amountAgorot: number;
  createdAt: Date;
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
      min: 1,
      validate: { validator: Number.isSafeInteger },
    },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false, strict: 'throw' },
);
// The two halves of the "last 10" query: sent and received, newest first.
transferSchema.index({ fromEmail: 1, createdAt: -1 });
transferSchema.index({ toEmail: 1, createdAt: -1 });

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
}

/** The three models on `connection`; resolves once their indexes exist. */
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
  await Promise.all(
    [transfers, refreshTokens, loginAttempts].map((m) => m.init()),
  );
  return { transfers, refreshTokens, loginAttempts };
}
