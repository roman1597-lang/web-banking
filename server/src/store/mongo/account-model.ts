// The Mongoose model of the `accounts` collection (docs/db-schema.yaml,
// DbAccount). A model = a class bound to one collection; its schema says
// which fields a document may hold and what each must be.

// `Schema` describes a document; `Connection` is one link to one database;
// `Model<T>` is the typed class that reads and writes the collection.
import { type Connection, type Model, Schema } from 'mongoose';
import { PASSCODE_TRIES } from '../../limits';
import type { Account } from '../store';

// D4: money is whole agorot. A plain `Number` field would accept 10.5 or
// 2**60, so every money and count field runs this check (Watch AI for: an
// unchecked `Number`).
const wholeNumber = {
  validator: Number.isSafeInteger,
  message: '{PATH} must be a whole number, got {VALUE}',
};

// The pending sign-up, nested inside its account (D61). `_id: false` =
// Mongoose adds no id of its own to the nested object.
const pendingSchema = new Schema(
  {
    passwordHash: { type: String, required: true },
    phone: { type: String, required: true },
    passcodeHash: { type: String, required: true },
    sentAt: { type: Date, required: true },
    // No TTL index here: it would delete the whole account (db-schema.yaml).
    expiresAt: { type: Date, required: true },
    triesLeft: {
      type: Number,
      required: true,
      min: 0,
      max: PASSCODE_TRIES,
      validate: wholeNumber,
    },
  },
  { _id: false },
);

// `Schema<Account>` ties the schema to the Account interface, so a field
// name typo here is a compile error. `versionKey: false` = no `__v` field:
// the store keeps its own random `version` (D66).
const accountSchema = new Schema<Account>(
  {
    // `unique: true` makes Mongoose build a unique index on email: the
    // database itself refuses a second account with the same email, even
    // when two requests race past the code's own check.
    email: { type: String, required: true, unique: true },
    verified: { type: Boolean, required: true },
    balanceAgorot: {
      type: Number,
      required: true,
      min: 0,
      validate: wholeNumber,
    },
    passwordHash: { type: String },
    phone: { type: String },
    pending: { type: pendingSchema },
    demo: { type: Boolean }, // D125: absent on real accounts
    expiresAt: { type: Date }, // D125: demo accounts only
    version: { type: String, required: true },
  },
  // `strict: 'throw'` = a field the schema does not list is an error,
  // not silently dropped.
  { versionKey: false, strict: 'throw' },
);
// TTL index (D125): MongoDB deletes an account once its `expiresAt` has
// passed, checking about once a minute. A document without the field is
// never touched, so this deletes demo accounts only. (`pending.expiresAt`
// is another path, with no index: see above.)
accountSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** The accounts model on `connection`; its indexes exist once it resolves. */
// `async` + `Promise<Model<Account>>` = callers `await` it. `init()` waits
// until the unique index is built: before that, a duplicate could slip in.
export async function accountModel(
  connection: Connection,
): Promise<Model<Account>> {
  // `connection.model(name, schema, collection)` registers the model on
  // this connection only, so each test database gets its own.
  const model = connection.model<Account>('Account', accountSchema, 'accounts');
  await model.init();
  return model;
}
