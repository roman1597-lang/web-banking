// The test database (D100): one per Jest worker, so test files running in
// parallel never see each other's data, and never Atlas (D16).

import os = require('node:os');
import { type Connection, createConnection } from 'mongoose';

/** A connection to this worker's empty database on the in-memory set. */
export async function testDatabase(): Promise<Connection> {
  // JEST_WORKER_ID = "1", "2", ... one per parallel worker process.
  const dbName = `wb_test_${process.env.JEST_WORKER_ID ?? '1'}`;
  const connection = await connect(dbName);
  // Each test file starts empty; files on one worker run one after another.
  await connection.dropDatabase();
  return connection;
}

/** A second connection to the same database, data kept: a "restart". */
export function reopen(connection: Connection): Promise<Connection> {
  return connect(connection.name);
}

async function connect(dbName: string): Promise<Connection> {
  const uri = process.env.MONGO_TEST_URI;
  // Watch AI for "a test on Atlas": only the local in-memory set may be
  // used, whatever the environment says.
  if (!uri?.startsWith('mongodb://127.0.0.1:')) {
    throw new Error('tests run on the in-memory replica set only');
  }
  // `runtimeAdapters` hands the driver Node's `os` module. The driver
  // loads it with a dynamic `import('os')`, which Jest's CommonJS sandbox
  // cannot run: the handshake then goes out without its metadata and the
  // server refuses it. The server process is not in Jest, so only tests
  // need this (an experimental option of the mongodb driver 7.8).
  return createConnection(uri, { dbName, runtimeAdapters: { os } })
    .asPromise();
}
