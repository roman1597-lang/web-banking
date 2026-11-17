// Account routes (spec tag Account): every one needs a login.
import { Router } from 'express';
import type { Deps } from '../app';
import { requireLogin, viewerEmail } from '../auth';
import { getAccount } from '../services/account';

export function accountRoutes(deps: Deps): Router {
  const router = Router();
  router.get('/account', requireLogin(deps), async (_req, res) => {
    res.status(200).json(await getAccount(deps, viewerEmail(res)));
  });
  return router;
}
