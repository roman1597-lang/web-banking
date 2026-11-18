// Transfer routes (spec tag Transfers): the login check runs first, so a
// request with no login is 401 before its body is read.
import { Router } from 'express';
import type { Deps } from '../app';
import { requireLogin, viewerEmail } from '../auth';
import { sendMoney } from '../services/transfer';
import { parseBody, TransferRequest } from '../validation';

export function transferRoutes(deps: Deps): Router {
  const router = Router();
  // `POST /api/transfers`. Handlers run left to right: requireLogin first.
  router.post('/transfers', requireLogin(deps), async (req, res) => {
    // `req.body` is `any`/unknown data from the client. parseBody checks it
    // against the schema and throws a 400 if it is wrong; `input` then has the
    // exact type { toEmail: string; amountAgorot: number }.
    const input = parseBody(TransferRequest, req.body);
    // 201 = "Created" (a new transfer record). The sender is the logged-in
    // user, never taken from the body, so nobody can send as someone else.
    res.status(201).json(await sendMoney(deps, viewerEmail(res), input));
  });
  return router;
}
