// The MongoDB store (phase 3, D100): the same `Store` interface as
// memory.ts, so services and routes do not change. This task builds the
// account half; refresh tokens and transfers follow in the next two tasks,
// and the app switches to this store when `memory.ts` goes (D100).

// `mongo` = the MongoDB driver that Mongoose wraps; its error class tells
// a duplicate-key refusal apart from a real failure.
import { type Connection, mongo } from 'mongoose';
import type { Account, Store } from '../store';
import { accountModel } from './account-model';

// 11000 = MongoDB's "duplicate key" error code: a unique index refused
// the write.
function isDuplicateKey(error: unknown): boolean {
  return error instanceof mongo.MongoServerError && error.code === 11000;
}

// A method whose task has not landed yet fails loudly instead of
// pretending to work.
function notYet(name: string, task: string): never {
  throw new Error(`mongo store: ${name} comes with the ${task} task`);
}

/** A store on `connection`; resolves once its indexes exist. */
export async function createMongoStore(connection: Connection): Promise<Store> {
  const accounts = await accountModel(connection);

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
    async swapAccount(email, expected, next) {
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

    async putRefreshToken() {
      notYet('putRefreshToken', 'refresh tokens (D101)');
    },
    async takeRefreshToken() {
      return notYet('takeRefreshToken', 'refresh tokens (D101)');
    },
    async recentTransfers() {
      return notYet('recentTransfers', 'transfers (D15)');
    },
    async transfer() {
      return notYet('transfer', 'transfers (D15)');
    },
  };
}
