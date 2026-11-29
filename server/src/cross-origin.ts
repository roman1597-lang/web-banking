// D7 (2026-11-22): the client runs on app.<domain> (static site), the API on
// api.<domain> (Render). Two ORIGINS (scheme + host + port differ), one
// SITE (same registrable domain): the SameSite=Lax login cookies still ride
// on fetch, but the browser asks CORS before it lets the page read an
// answer. Two steps, both keyed on the one origin in APP_ORIGIN:
//   1. CORS: tells the browser that APP_ORIGIN may read answers and send
//      cookies. It only hides answers; the request itself still runs.
//   2. The Origin check: refuses a state-changing request from any other
//      origin, so it never runs (CSRF defence on top of Lax, OWASP).

// `cors` is the expressjs package (2.8.6); it answers preflights and adds
// the Access-Control-* headers. Default import thanks to esModuleInterop.
import cors from 'cors';
// `RequestHandler` = the type of a middleware: (req, res, next) => void.
import type { RequestHandler } from 'express';
import { ApiError } from './errors';

/** CORS for exactly `appOrigin`, with credentials (the login cookies). */
export function corsFor(appOrigin: string): RequestHandler {
  return cors({
    // An ARRAY, not a string: the package then compares the request's
    // Origin with `===` and sends no Allow-Origin on a miss. (A string is
    // sent to every caller, and the browser alone would refuse.)
    origin: [appOrigin],
    // Access-Control-Allow-Credentials: true, or the browser drops the
    // answer to a fetch with `credentials: 'include'`. Browsers refuse it
    // with `*`, so the origin above must be exact.
    credentials: true,
    // Only what the spec uses: GET and POST, JSON bodies, and the optional
    // transfer header (D64). The default would allow every method and echo
    // any requested header.
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Idempotency-Key'],
    // Access-Control-Expose-Headers: across origins the page reads only
    // safelisted response headers (Content-Type and a few others). A 429's
    // wait (Retry-After) is not one, so without this it reads as null.
    exposedHeaders: ['Retry-After'],
  });
}

// Methods that change nothing (D5: no state change on GET). OPTIONS is the
// preflight itself, already answered by CORS above.
// `new Set([...])` = a collection with a fast `.has()` lookup.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** True when a request's Origin header may pass: absent, or exactly
 * `appOrigin`. Browsers send Origin on every cross-origin request, every
 * POST and every WebSocket handshake; they leave it out only on a
 * same-origin GET or HEAD, such as our own page's Socket.IO polling. So a
 * missing one is our own page or no browser at all (curl, Postman, a Node
 * script, which hold no victim's cookies), and a foreign page is always
 * caught. The routes below and the Socket.IO handshake (sockets.ts, D131)
 * share this one rule. */
// `origin: string | undefined` = the header's text, or undefined if absent.
export function originAllowed(
  origin: string | undefined,
  appOrigin: string,
): boolean {
  // Exact match only: 'http://', another port, a sibling host such as
  // api.<domain> (same site, so Lax sends the cookies) and 'null' (a
  // sandboxed page) all differ from APP_ORIGIN, and are refused.
  return origin === undefined || origin === appOrigin;
}

/** 403 FOREIGN_ORIGIN for a state-changing request whose Origin header
 * names another origin. Browsers send Origin on every POST, so a missing
 * one means no browser (curl, Postman): no cookies to abuse, so it passes. */
export function rejectForeignOrigin(appOrigin: string): RequestHandler {
  // The returned arrow function is the middleware; `_res` is unused.
  return (req, _res, next) => {
    // A safe method changes nothing; any other passes only from APP_ORIGIN
    // or from no browser at all (originAllowed above).
    if (
      SAFE_METHODS.has(req.method) ||
      originAllowed(req.headers.origin, appOrigin)
    ) {
      // Allowed: hand the request on to the next middleware.
      return next();
    }
    // `next(error)` skips to the one error handler (D9): JSON 403.
    next(
      new ApiError(
        403,
        'FOREIGN_ORIGIN',
        'This request came from another origin.',
      ),
    );
  };
}
