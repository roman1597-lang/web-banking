// Runs the assistant's eval (box 95) on a MongoDB of its own: an in-memory
// one, started here and stopped after, so no run can reach Atlas (D183).
// Never deployed: nothing under eval/ is (box 96), so it may use the
// test-only mongodb-memory-server. From server/, after `npm run build`:
//   node eval/assistant-eval.js cases [--model <id>] [--break <name>]
// It hands its words to dist/src/admin/assistant-eval-cli.js, with the
// keys in server/.env, and exits with its code (README.md, "Running it").
// EVAL_ENV_FILE names another keys file: a worktree with no .env then
// runs on the main folder's keys, and its results stay in the worktree.
// With --break, it runs that file in a copy of the server built now with
// the break planted (assistant-break.js, D184).
'use strict';

const { spawn } = require('node:child_process');
const { closeSync, existsSync, openSync, rmSync } = require('node:fs');
const { constants, tmpdir } = require('node:os');
const { join } = require('node:path');
const { parseArgs } = require('node:util');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { buildBreak } = require('./assistant-break');

const SERVER = join(__dirname, '..');
const CLI = 'dist/src/admin/assistant-eval-cli.js';
/** One eval on this machine at a time: each folder has its own spend
 * file, so two folders' evals at once could pass the $5 cap together. */
const MACHINE_LOCK = join(tmpdir(), 'web-banking-assistant-eval.lock');
/** The keys: never read here, only handed to the eval's process. */
const ENV_FILE = process.env.EVAL_ENV_FILE || join(SERVER, '.env');

/** Runs the eval's command in `server`; resolves to its exit code. */
function runCli(server, uri) {
  const cli = spawn(
    process.execPath,
    // The keys are the real server's, a break's copy has none.
    [`--env-file=${ENV_FILE}`, join(server, CLI), ...process.argv.slice(2)],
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

/** The break the words ask for, if any; the rest is the CLI's to check. */
function askedBreak(args) {
  const options = { break: { type: 'string' } };
  const { values } = parseArgs({ args, options, strict: false, allowPositionals: true });
  return typeof values.break === 'string' ? values.break : undefined;
}

async function main() {
  // The path only, never the file's text.
  if (!existsSync(ENV_FILE)) throw new Error(`No keys file at ${ENV_FILE}: set EVAL_ENV_FILE to the server's .env`);
  try {
    closeSync(openSync(MACHINE_LOCK, 'wx'));
  } catch {
    throw new Error(`Another eval runs on this machine (${MACHINE_LOCK}): wait, or delete it once none runs`);
  }
  try {
    return await launch();
  } finally {
    rmSync(MACHINE_LOCK, { force: true });
  }
}

async function launch() {
  const planted = askedBreak(process.argv.slice(2));
  // Before the database: a break that no longer fits stops here.
  const made = planted === undefined ? undefined : buildBreak(planted);
  try {
    const server = made ? made.server : SERVER;
    if (!existsSync(join(server, CLI))) throw new Error('No build: run `npm run build -w server` from the repo root first');
    // As the tests' (test/mongo-setup.ts): transactions need a replica set.
    const set = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    try {
      return await runCli(server, set.getUri());
    } finally {
      await set.stop();
    }
  } finally {
    // The copy's links go with it, never what they point to.
    if (made) rmSync(made.copy, { recursive: true, force: true });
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
