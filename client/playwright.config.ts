// E2E (D8, D108, D110): Playwright drives Chrome against the real API on
// an in-memory MongoDB (e2e/start-api.mjs) and the production build served
// by `vite preview`: two origins, one site (D7). The deployed site is one
// origin (D126), so this run is the stricter case: CORS must work.
// Run from client/ (once: each run starts on a fresh database):
//   npx playwright test
// The deployed site (D113, D118):  E2E_DEPLOYED=1 npx playwright test
// reads real accounts from e2e/deployed.env (git-ignored by `*.env`) and
// starts no local server.
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const deployed = process.env.E2E_DEPLOYED === '1';
if (deployed) {
  // `new URL(path, import.meta.url)` = a path next to this file.
  const file = fileURLToPath(new URL('./e2e/deployed.env', import.meta.url));
  // Node's built-in .env reader; it throws when the file is missing.
  process.loadEnvFile(file);
  // No sign-up address: the deployed run skips sign-up (D113, D123).
  for (const name of [
    'E2E_SENDER_EMAIL',
    'E2E_SENDER_PASSWORD',
    'E2E_RECEIVER_EMAIL',
  ]) {
    // No silent fallback to the seed users: production refuses them (D98).
    if (!process.env[name]) {
      throw new Error(`${name} is empty in e2e/deployed.env (see the .example)`);
    }
  }
}

// `??` = use the right side when the variable is not set.
const APP = deployed
  ? (process.env.E2E_APP_URL ?? 'https://web-banking-app.onrender.com')
  : 'http://localhost:4173';
const API = deployed
  ? (process.env.E2E_API_URL ?? 'https://web-banking-app.onrender.com')
  : 'http://localhost:3100';
// The deployed run's global setup reads it (e2e/wait-for-api.ts).
process.env.E2E_API_URL = API;

const localServers = [
  {
    command: 'npm --prefix ../server run build && node e2e/start-api.mjs',
    url: `${API}/api/account`, // 401 = up
    reuseExistingServer: false,
    timeout: 120_000,
  },
  {
    command:
      'npx vite build --outDir e2e/dist/app && ' +
      'npx vite preview --outDir e2e/dist/app --port 4173 --strictPort',
    url: APP,
    env: { VITE_API_BASE_URL: API },
    reuseExistingServer: false,
    timeout: 120_000,
  },
];

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'e2e/dist/results', // `dist/` is git-ignored
  reporter: 'list',
  workers: 1, // one sender: its transfers must not interleave
  use: { baseURL: APP, channel: 'chrome' }, // the installed Google Chrome
  // D118: a sleeping free instance wakes in about a minute; wait for it.
  ...(deployed ? { globalSetup: './e2e/wait-for-api.ts' } : {}),
  webServer: deployed ? [] : localServers,
});
