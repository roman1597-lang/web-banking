// Transfer routes (spec tag Transfers): the login check runs first, so a
// request with no login is 401 before its body is read.
// `Router` (the group of routes) and `express` come from the same package.
import { Router } from 'express';
import type { Deps } from '../app';
import { requireLogin, viewerEmail } from '../auth';
import { sendMoney } from '../services/transfer';
import { parseBody, TransferHeaders, TransferRequest } from '../validation';

// Builds the transfer routes; app.ts calls it and mounts the result.
export function transferRoutes(deps: Deps): Router {
  // A new empty group of routes.
  const router = Router();
  // `POST /api/transfers`. Handlers run left to right: requireLogin first.
  // `router.post` = answer POST requests (sending data to change something).
  router.post('/transfers', requireLogin(deps), async (req, res) => {
    // `req.body` is `any`/unknown data from the client. parseBody checks it
    // against the schema and throws a 400 if it is wrong; `input` then has the
    // exact type { toEmail: string; amountAgorot: number }.
    const input = parseBody(TransferRequest, req.body);
    // 201 = "Created" (a new transfer record). The sender is the logged-in
    // user, never taken from the body, so nobody can send as someone else.
    // `sendMoney` does the real work; `await` waits for it.
    // D64: the optional Idempotency-Key header, checked like a body field.
    // `req.get(name)` = the header's value, or undefined.
    const headers = parseBody(TransferHeaders, {
      'Idempotency-Key': req.get('Idempotency-Key'),
    });
    const key = headers['Idempotency-Key'];
    res.status(201).json(await sendMoney(deps, viewerEmail(res), input, key));
  });
  // Hand the group of routes back to app.ts.
  return router;
}
