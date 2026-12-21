// The video call routes (spec tag Calls, D207-D211).

import { Router } from 'express';
import type { Deps } from '../app';
import { requireLogin, viewerEmail } from '../auth';
import { startCall } from '../services/start-call';
import { CallRequest, parseBody } from '../validation';

export function callRoutes(deps: Deps): Router {
  const router = Router();
  router.post('/calls', requireLogin(deps), async (req, res) => {
    const { topic } = parseBody(CallRequest, req.body);
    // Who calls is the login's account, never a field of the body.
    const call = await startCall(deps, viewerEmail(res), topic);
    // It holds a token: no browser or CDN may keep it.
    res.status(201).set('Cache-Control', 'no-store').json(call);
  });
  return router;
}
