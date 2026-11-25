// Health route (spec tag Health, D121): no login, no database read.

// `Router` = a mini-app that holds a group of routes; app.ts mounts it.
import { Router } from 'express';

// The answer is fixed: if this code runs, the process is up. The server
// connects to MongoDB before it listens (D16), so no extra check is needed.
export function healthRoutes(): Router {
  const router = Router();
  // `GET /api/health`; `_req` = the request, unused.
  router.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });
  return router;
}
