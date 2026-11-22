// Vite builds the client and serves it in development (D104).
import react from '@vitejs/plugin-react';
// `vitest/config`'s defineConfig = Vite's, plus the `test` block.
import { defineConfig } from 'vitest/config';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // D7: in production Express serves this app and the API from one
    // origin. In development the dev server (port 5173) forwards /api to
    // the API (port 3000), so the client still calls relative /api URLs
    // and the browser sees one origin: cookies flow, no CORS.
    proxy: { '/api': 'http://localhost:3000' },
  },
  test: {
    // D109: the recurring unit tests cover pure logic (`*.test.ts`). Page
    // tests (`*.test.tsx`) run once per page, by hand, not in CI.
    include: ['src/**/*.test.ts'],
  },
});
