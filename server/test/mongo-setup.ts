// Jest's globalSetup (jest.config.js): runs once per `npm test`, before
// any test file, and starts one in-memory MongoDB replica set (D16,
// D100); mongo-teardown.ts stops it after the last file. Transactions
// need a replica set, and a single node is enough to be one.

import { MongoMemoryReplSet } from 'mongodb-memory-server';

// globalSetup and globalTeardown run in the same process, so a global
// variable carries the running set from one to the other.
declare global {
  // `var` (not let) is how TypeScript declares a property of globalThis.
  var mongoReplSet: MongoMemoryReplSet | undefined;
}

export default async function setup(): Promise<void> {
  // `count: 1` = one node; `wiredTiger` = the storage engine that supports
  // transactions (the in-memory default does not).
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  globalThis.mongoReplSet = replSet;
  // Test workers start after this runs, so they inherit the variable.
  process.env.MONGO_TEST_URI = replSet.getUri();
}
