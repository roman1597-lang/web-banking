// Vite builds the client and serves it in development (D104).
import react from '@vitejs/plugin-react';
// `vitest/config`'s defineConfig = Vite's, plus the `test` block.
import { defineConfig } from 'vitest/config';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Deployed, the static site forwards /api/* to the API: one origin
    // (D126). In development the dev server (port 5173) does the same,
    // forwarding /api to the API (port 3000), so the browser sees one
    // origin, and the API's APP_ORIGIN default matches.
    // `ws: true` also forwards WebSocket upgrades, so the notices socket
    // (D131, /api/socket.io) gets WebSocket in dev, not only polling.
    proxy: { '/api': { target: 'http://localhost:3000', ws: true } },
  },
  test: {
    // D109: the recurring unit tests cover pure logic (`*.test.ts`). Page
    // tests (`*.test.tsx`) run once per page, by hand, not in CI.
    include: ['src/**/*.test.ts'],
  },
});
