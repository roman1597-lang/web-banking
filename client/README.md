# Web banking client

React + TypeScript + Material UI, built by Vite (phase 5, D104).

- `npm run dev -w client` - the dev server on port 5173; it forwards
  `/api` to the API on port 3000 (start that with `npm start -w server`).
- `npm run build -w client` - type check, then the production build in
  `client/dist/`, which Vercel serves at `app.<domain>` (D7).
- `npm run gen:types -w client` - regenerates `src/api/schema.d.ts` from
  `docs/openapi.yaml` (D106). Run it after every spec change.
