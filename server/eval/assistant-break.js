// The assistant eval's planted breaks (box 95, D184). A break is a few
// edits, listed in assistant/breaks.json, made to a copy of the server
// that is then built; assistant-eval.js runs that copy. So no shipped
// build can hold a break. Each edit must match its file exactly once:
// when the code moves on, the break stops with a clear line instead of
// planting something else.
'use strict';

const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, sep } = require('node:path');

const SERVER = join(__dirname, '..');
/** The suite's line that names the break a build holds: none here. */
const PLANTED_FROM = 'const PLANTED = undefined as string | undefined;';
const SUITE = 'src/admin/assistant-eval-suite.ts';

/** The breaks, as assistant/breaks.json lists them. */
function loadBreaks() {
  return JSON.parse(fs.readFileSync(join(__dirname, 'assistant/breaks.json'), 'utf8'));
}

/** A short hash of a break's edits: in its name, so a changed break gets
 * new settings, and D144 lets it run again. */
function hashOf(edits) {
  return createHash('sha256').update(JSON.stringify(edits)).digest('hex').slice(0, 8);
}

/** `from` replaced by `to` in `file` under `server`; throws unless it is
 * there exactly once, or if `file` is not in the copy's src/ (eval/ and
 * the packages are links to the real ones). */
function replaceOnce(server, file, from, to) {
  const path = resolve(server, file);
  if (!path.startsWith(join(server, 'src') + sep)) {
    throw new Error(`A break edits only src/, not ${file}: fix eval/assistant/breaks.json`);
  }
  const text = fs.readFileSync(path, 'utf8');
  if (text.split(from).length !== 2) {
    throw new Error(`The break no longer fits ${file}: fix eval/assistant/breaks.json`);
  }
  fs.writeFileSync(path, text.replace(from, () => to));
}

/** A copy of the server's code with break `name` in it, not yet built:
 * `<copy>/server`, whose eval/ and packages are links to the real ones, so
 * the results and the spend land in the real folder. The caller removes
 * `copy`; removing it removes the links, never what they point to. */
function copyWithBreak(name, breaks = loadBreaks()) {
  const planted = breaks.find((one) => one.name === name);
  if (!planted) throw new Error(`--break: one of ${breaks.map((one) => one.name).join(', ')}`);
  const copy = fs.mkdtempSync(join(tmpdir(), 'assistant-eval-break-'));
  const server = join(copy, 'server');
  try {
    fs.mkdirSync(server);
    for (const part of ['src', 'package.json', 'tsconfig.json', 'tsconfig.build.json']) {
      fs.cpSync(join(SERVER, part), join(server, part), { recursive: true });
    }
    fs.symlinkSync(join(SERVER, '../node_modules'), join(copy, 'node_modules'));
    fs.symlinkSync(join(SERVER, 'eval'), join(server, 'eval'));
    for (const { file, from, to } of planted.edits) replaceOnce(server, file, from, to);
    const named = `${name}@${hashOf(planted.edits)}`;
    replaceOnce(server, SUITE, PLANTED_FROM, `const PLANTED = ${JSON.stringify(named)} as string | undefined;`);
    return { copy, server };
  } catch (err) {
    fs.rmSync(copy, { recursive: true, force: true });
    throw err;
  }
}

/** The copy, built with the server's own build settings. */
function buildBreak(name) {
  const made = copyWithBreak(name);
  try {
    const tsc = require.resolve('typescript/bin/tsc');
    execFileSync(process.execPath, [tsc, '-p', join(made.server, 'tsconfig.build.json')], { stdio: 'inherit' });
    return made;
  } catch (err) {
    fs.rmSync(made.copy, { recursive: true, force: true });
    throw err;
  }
}

module.exports = { buildBreak, copyWithBreak, hashOf, loadBreaks, PLANTED_FROM };
