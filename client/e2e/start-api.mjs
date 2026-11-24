// E2E only (D110): the real API (server/dist) on a throwaway in-memory
// MongoDB, with test-only seed users (D98, D108). Atlas is never touched.
// Playwright starts this (playwright.config.ts) and stops it after the run.
// `createRequire` = a CommonJS `require` that resolves from a given file.
import { createRequire } from 'node:module';

// Only the server declares mongodb-memory-server, so resolve it from
// there, not from client/ (that worked only through npm hoisting).
const fromServer = createRequire(new URL('../../server/package.json', import.meta.url));
const { MongoMemoryReplSet } = fromServer('mongodb-memory-server');
// The mongod the server tests use, already cached. One version, kept in
// server/package.json ("config"), never copied here.
const { config } = fromServer('./package.json');
process.env.MONGOMS_VERSION ??= config.mongodbMemoryServer.version;
// Transactions (D101) need a replica set on wiredTiger.
const db = await MongoMemoryReplSet.create({
  replSet: { count: 1, storageEngine: 'wiredTiger' },
});
// Throwaway values: nothing here is a real secret.
Object.assign(process.env, {
  MONGODB_URI: db.getUri('webbanking-e2e'),
  PASSCODE_KEY: 'e2e-only-passcode-key-0123456789-abcdefghijk',
  JWT_SECRET: 'e2e-only-jwt-secret-9876543210-ZYXWVUTSRQPON',
  COOKIE_SECURE: 'false', // http on localhost
  PORT: '3100', // port 3000 is taken by another server on this machine
  APP_ORIGIN: 'http://localhost:4173', // vite preview: same site, other origin (D7)
  SEED_EMAIL: 'sender@example.com',
  SEED_RECEIVER_EMAIL: 'receiver@example.com',
  SEED_PASSWORD: 'e2e seed password only',
});
// Stop mongod with this process.
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => void db.stop().then(() => process.exit(0)));
// server.js runs main() on import: connect, seed, listen (D81).
await import('../../server/dist/src/server.js');
