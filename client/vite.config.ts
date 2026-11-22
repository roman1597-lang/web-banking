// Vite builds the client and serves it in development (D104).
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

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
});
