// Jest runs the TypeScript tests through ts-jest in transpile-only mode;
// `npm run typecheck` type-checks them (D68). CommonJS (D87): jose ships only as ES modules, which Jest's
// CommonJS runtime cannot load, so ts-jest compiles jose's .js files too;
// every other package in node_modules stays untransformed.
// This file is plain JavaScript (.js), so it has no type annotations.
// `require('node:os')` = Node's built-in module about the machine.
const os = require('node:os');

/** @type {import('jest').Config} */
// `module.exports = {...}`: CommonJS syntax, the way a .js file gives Jest its
// settings (ES `export default` is not used in this project; D87).
// The same test as heavy.sh's (CI `true` or `1`, or HEAVY_OFF `1`: the
// suite runs uncapped), and as halves.sh's; keep the three in step.
const capped =
  !['true', '1'].includes(process.env.CI ?? '') && process.env.HEAVY_OFF !== '1';

module.exports = {
  // Outside CI and HEAVY_OFF, where heavy.sh caps the run (2600M, no swap):
  // one test process, even when the cap is absent (a plain `npx jest`, no
  // systemd); pass `--maxWorkers=N` for more. Since phase 9 each worker
  // starts at about 500 MB (the app and LangChain), so 4 workers, mongod and
  // a third node process at about 600 MB passed the cap before any file
  // finished, and 2 workers did too (2026-12-09, the kernel's log); in one
  // process the suite passed in 170 s. Uncapped (CI): at most 4 at
  // once, 2 CPUs left free; a 4-CPU CI runner gets 2. The cap is set by
  // RAM, not CPUs: on 2026-11-19, 10 workers on a 7.4 GB machine got VS
  // Code OOM-killed (systemd-oomd, 4.1 GB in its cgroup).
  // `availableParallelism()` = CPUs Node may use; `Math.max(1, ...)` keeps
  // at least one.
  maxWorkers: capped ? 1 : Math.min(4, Math.max(1, os.availableParallelism() - 2)),
  // Run tests in a plain Node environment (no browser).
  testEnvironment: 'node',
  // `<rootDir>` = the folder holding this file; only look in `test/`.
  roots: ['<rootDir>/test'],
  // Once per run: start the in-memory replica set first, stop it last
  // (D100). The mongod version is pinned in package.json's `config`.
  globalSetup: '<rootDir>/test/mongo-setup.ts',
  globalTeardown: '<rootDir>/test/mongo-teardown.ts',
  // 20 s per test, not 5: every test now waits on the shared mongod, and
  // under 10 workers a slow one passed 5 s (2026-11-19, 1 run in 5).
  testTimeout: 20_000,
  // In each test file: close its database connection at the end.
  setupFilesAfterEnv: ['<rootDir>/test/mongo-hooks.ts'],
  // `transform` = how to convert files before Jest runs them.
  transform: {
    // Regex: any file ending in .ts uses ts-jest with tsconfig.jest.json,
    // which turns on `isolatedModules`: each file is only transpiled, not
    // type-checked, so a worker skips the full type program and uses far
    // less memory. `npm run typecheck` still type-checks src/ and test/
    // (D68), locally and in CI.
    // The `\\.` is a literal dot (the extra backslash is for JavaScript text).
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.jest.json' }],
    // jose's JavaScript files are ES modules, so compile them to CommonJS.
    '^.+/node_modules/jose/.+\\.js$': [
      'ts-jest',
      { tsconfig: { allowJs: true, module: 'commonjs' } },
    ],
  },
  // Do not transform files in node_modules, except jose (`(?!...)` = "not
  // followed by").
  transformIgnorePatterns: ['/node_modules/(?!jose/)'],
};
