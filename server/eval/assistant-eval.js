// Runs the assistant's eval (box 95) on a MongoDB of its own: an in-memory
// one, started here and stopped after, so no run can reach Atlas (D183).
// Never deployed: nothing under eval/ is (box 96), so it may use the
// test-only mongodb-memory-server. From server/, after `npm run build`:
//   node eval/assistant-eval.js cases [--model <id>]
// It hands its words to dist/src/admin/assistant-eval-cli.js, with the
// keys in server/.env, and exits with its code (README.md, "Running it").
'use strict';

const { spawn } = require('node:child_process');
const { constants } = require('node:os');
const { join } = require('node:path');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const SERVER = join(__dirname, '..');

/** Runs the eval's command; resolves to its exit code. */
function runCli(uri) {
  const cli = spawn(
    process.execPath,
    [`--env-file=${join(SERVER, '.env')}`, join(SERVER, 'dist/src/admin/assistant-eval-cli.js'), ...process.argv.slice(2)],
    // The shell's value beats the env file's, so this address is used.
    { stdio: 'inherit', env: { ...process.env, EVAL_MONGODB_URI: uri } },
  );
  return new Promise((resolve) => {
    cli.on('error', () => resolve(1));
    // Killed by a signal: 128 and its number, as a shell reports it.
    cli.on('exit', (code, signal) => resolve(code ?? 128 + (constants.signals[signal] ?? 0)));
  });
}

async function main() {
  // Ctrl-C reaches the eval too: wait for it to end, then stop the database.
  process.on('SIGINT', () => undefined);
  // As the tests' (test/mongo-setup.ts): transactions need a replica set.
  const set = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  try {
    return await runCli(set.getUri());
  } finally {
    await set.stop();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (err) => {
    console.error(err instanceof Error ? err.message : 'unknown error');
    process.exitCode = 1;
  },
);
