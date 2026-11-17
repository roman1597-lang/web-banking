// Transfer routes (spec tag Transfers): the login check runs first, so a
// request with no login is 401 before its body is read.
import { Router } from 'express';
import type { Deps } from '../app';
import { requireLogin, viewerEmail } from '../auth';
import { sendMoney } from '../services/transfer';
import { parseBody, TransferRequest } from '../validation';

export function transferRoutes(deps: Deps): Router {
  const router = Router();
  router.post('/transfers', requireLogin(deps), async (req, res) => {
    const input = parseBody(TransferRequest, req.body);
    res.status(201).json(await sendMoney(deps, viewerEmail(res), input));
  });
  return router;
}
