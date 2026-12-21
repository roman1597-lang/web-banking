// The video call routes (spec tag Calls, D207-D211).

import { Router } from 'express';
import type { Deps } from '../app';
import { requireLogin, viewerEmail } from '../auth';
import { readCookie } from '../cookies';
import { HANG_UP_HOURS } from '../services/calls';
import { endCall, joinCall } from '../services/join-call';
import { startCall } from '../services/start-call';
import { CallRequest, InvitedCallRequest, parseBody } from '../validation';

const INVITE_COOKIE = 'call_invite';

export function callRoutes(deps: Deps): Router {
  const router = Router();
  router.post('/calls', requireLogin(deps), async (req, res) => {
    const { topic } = parseBody(CallRequest, req.body);
    // Who calls is the login's account, never a field of the body.
    const call = await startCall(deps, viewerEmail(res), topic);
    // It holds a token: no browser or CDN may keep it.
    res.status(201).set('Cache-Control', 'no-store').json(call);
  });
  // Support, from the mailed link: no login, and a login cookie is ignored.
  router.post('/calls/invited', async (req, res) => {
    const { code } = parseBody(InvitedCallRequest, req.body);
    const { call, cookie } = await joinCall(deps, code, readCookie(req, INVITE_COOKIE));
    if (cookie !== undefined) {
      res.cookie(INVITE_COOKIE, cookie, {
        httpOnly: true,
        sameSite: 'lax',
        secure: deps.config.secureCookies,
        path: '/api/calls/invited', // this route and its `/end`
        maxAge: HANG_UP_HOURS * 60 * 60 * 1000, // Express takes milliseconds
      });
    }
    res.status(201).set('Cache-Control', 'no-store').json(call);
  });
  // Works with calls off too: closing a call needs nothing from JaaS.
  router.post('/calls/invited/end', async (req, res) => {
    const { code } = parseBody(InvitedCallRequest, req.body);
    await endCall(deps, code, readCookie(req, INVITE_COOKIE));
    res.status(204).end();
  });
  return router;
}
