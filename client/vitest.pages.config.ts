// D109: page tests, run once per page by hand, never in CI:
//   npx vitest run --config vitest.pages.config.ts
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom', // a fake browser DOM for React to render into
    include: ['src/**/*.test.tsx'],
  },
});
