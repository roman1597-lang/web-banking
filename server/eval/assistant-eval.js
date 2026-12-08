// Runs the assistant's eval (box 95) on a MongoDB of its own: an in-memory
// one, started here and stopped after, so no run can reach Atlas (D183).
// Never deployed: nothing under eval/ is (box 96), so it may use the
// test-only mongodb-memory-server. From server/, after `npm run build`:
//   node eval/assistant-eval.js cases [--model <id>]
// It hands its words to dist/src/admin/assistant-eval-cli.js, with the
// keys in server/.env, and exits with its code (README.md, "Running it").
'use strict';

const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const { constants } = require('node:os');
const { join } = require('node:path');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const SERVER = join(__dirname, '..');
const CLI = join(SERVER, 'dist/src/admin/assistant-eval-cli.js');

/** Runs the eval's command; resolves to its exit code. */
function runCli(uri) {
  const cli = spawn(
    process.execPath,
    [`--env-file=${join(SERVER, '.env')}`, CLI, ...process.argv.slice(2)],
    // The shell's value beats the env file's, so this address is used.
    { stdio: 'inherit', env: { ...process.env, EVAL_MONGODB_URI: uri } },
  );
  // A stop sent to this process goes to the eval too; a second one, of
  // any kind, ends it at once (its lock file stays: README.md). A Ctrl-C
  // in the terminal reaches the eval twice, from the terminal and from
  // here: harmless while the eval has no SIGINT handler of its own.
  let stops = 0;
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => cli.kill(stops++ > 0 ? 'SIGKILL' : signal));
  }
  return new Promise((resolve) => {
    cli.on('error', (err) => {
      console.error(`The eval didn't start: ${err.message}`);
      resolve(1);
    });
    // Killed by a signal: 128 and its number, as a shell reports it.
    cli.on('exit', (code, signal) => resolve(code ?? 128 + (constants.signals[signal] ?? 0)));
  });
}

async function main() {
  if (!existsSync(CLI)) throw new Error('No build: run `npm run build -w server` from the repo root first');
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
