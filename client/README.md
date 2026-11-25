# Web banking client

React + TypeScript + Material UI, built by Vite (phase 5, D104).

- `npm run dev -w client` - the dev server on port 5173; it forwards
  `/api` to the API on port 3000 (start that with `npm start -w server`).
- `npm run build -w client` - type check, then the production build in
  `client/dist/`, which a Render static site serves at `app.<domain>` (D7).
- Production (D7): Render builds `client/` with `VITE_API_BASE_URL` =
  `https://api.<domain>`; its rewrite `/*` -> `/index.html` sends every
  page URL to `index.html`, so React Router shows it after a reload.
- `npx playwright test` (from `client/`) - the E2E path in Chrome (D8,
  D110): it builds and starts the API on a throwaway in-memory MongoDB
  (port 3100) and the production client (`vite preview`, port 4173).
- `npm run gen:types -w client` - regenerates `src/api/schema.d.ts` from
  `docs/openapi.yaml` (D106). Run it after every spec change.
