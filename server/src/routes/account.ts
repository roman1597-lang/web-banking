// Account routes (spec tag Account): every one needs a login.

// `Router` = a mini-app that holds a group of routes; app.ts mounts it.
import { Router } from 'express';
// `../` = up one folder, to src/.
import type { Deps } from '../app';
// requireLogin = the login check (middleware). viewerEmail = reads the
// logged-in email back out.
import { requireLogin, viewerEmail } from '../auth';
import { getAccount } from '../services/account';

// A "routes function": takes the dependencies, returns a Router.
export function accountRoutes(deps: Deps): Router {
  // A new empty group of routes; the line below adds one to it.
  const router = Router();
  // Handle `GET /api/account` (the `/api` prefix comes from app.ts). Arguments
  // after the path run in order: first requireLogin (stops with 401 if not
  // logged in), then our handler.
  // `_req` = the request, unused. `async` because we `await` the account.
  // `router.get` = answer GET requests (reading data, no change).
  router.get('/account', requireLogin(deps), async (_req, res) => {
    // viewerEmail(res) = the email that requireLogin stored; getAccount builds
    // the dashboard data; `.json(...)` sends it with status 200.
    res.status(200).json(await getAccount(deps, viewerEmail(res)));
  });
  // Hand the group of routes back to app.ts.
  return router;
}
