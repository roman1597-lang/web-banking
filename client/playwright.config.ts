// E2E (D8, D108, D110): Playwright drives Chrome against the real API on
// an in-memory MongoDB (e2e/start-api.mjs) and the production build served
// by `vite preview`: two origins, one site, as on Vercel + Render (D7).
// Run from client/ (twice for the done-when):  npx playwright test
import { defineConfig } from '@playwright/test';

const APP = 'http://localhost:4173';
const API = 'http://localhost:3100';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'e2e/dist/results', // `dist/` is git-ignored
  reporter: 'list',
  workers: 1, // one seed sender: its transfers must not interleave
  use: { baseURL: APP, channel: 'chrome' }, // the installed Google Chrome
  webServer: [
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
  ],
});
