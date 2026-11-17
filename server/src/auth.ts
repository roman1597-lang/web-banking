// The login check for protected routes (D5, D94): the access JWT from its
// httpOnly cookie, verified with the algorithm pinned to HS256, so a token
// with `alg: none` or another algorithm is refused, and with the time from
// the clock (D81). Anything wrong is 401 NOT_LOGGED_IN; the client then
// calls POST /auth/refresh and repeats the call.
import type { RequestHandler, Response } from 'express';
import { jwtVerify } from 'jose';
import type { Deps } from './app';
import { readCookie } from './cookies';
import { ApiError } from './errors';

export function requireLogin(deps: Deps): RequestHandler {
  const key = new TextEncoder().encode(deps.config.jwtSecret);
  return async (req, res, next) => {
    const token = readCookie(req, 'access_token');
    let email: string | undefined;
    if (token) {
      try {
        const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'], currentDate: deps.clock.now() });
        if (typeof payload.sub === 'string') email = payload.sub;
      } catch {
        // a bad signature, an expired or malformed token: the same 401 below
      }
    }
    if (!email) {
      next(new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.'));
      return;
    }
    res.locals.email = email;
    next();
  };
}

/** The logged-in email that requireLogin put on the response. */
export function viewerEmail(res: Response): string {
  return res.locals.email as string;
}
