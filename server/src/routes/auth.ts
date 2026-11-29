// Auth routes (spec tag Auth). Each route parses its body, calls its service
// and sends the result; errors go to the one error handler (D9).

// `type Response` is the Express response type (type-only); `Router` is real
// code. Both come from the same package in one import line.
import { type Response, Router } from 'express';
// `../` = go up one folder (from routes/ back to src/).
import type { Deps } from '../app';
import { readCookie } from '../cookies';
import { createDemoLimit, startDemo } from '../services/demo';
import { createLoginLimits, logIn } from '../services/login';
import { resendPasscode } from '../services/resend';
import { signUp } from '../services/signup';
// Several names from one file, inside braces. `ACCESS_LIFETIME_S` is a
// constant (all capitals by convention = a fixed value).
import {
  ACCESS_LIFETIME_S,
  issueLoginTokens,
  type LoginTokens,
  makeLoginTokens,
  REFRESH_LIFETIME_S,
  revokeRefreshToken,
  useRefreshToken,
} from '../services/tokens';
import { verifyPasscode } from '../services/verify';
import { warnIfUntrustedProxy } from '../trusted-proxies';
import {
  EmailOnly,
  LoginRequest,
  parseBody,
  SignUpRequest,
  VerifyRequest,
} from '../validation';

/** Both login cookies (D5, D32): httpOnly and SameSite=Lax set explicitly;
 * the refresh cookie goes only to /api/auth; Secure once on HTTPS. */
// Sets two cookies on the response. `: void` = returns nothing.
// `res: Response` = the response object; `tokens` = the two token strings.
function setLoginCookies(
  res: Response,
  tokens: LoginTokens,
  secure: boolean,
): void {
  // Options shared by both cookies:
  //   httpOnly: JavaScript in the page cannot read the cookie (blocks theft by
  //   XSS).
  //   sameSite 'lax': the browser does not send it on cross-site POSTs (CSRF
  //   defence).
  //   secure: send only over HTTPS (shorthand for `secure: secure`).
  // `as const` freezes the literal types, so 'lax' is the exact type 'lax'
  // and not just `string`, which Express's types require.
  const base = { httpOnly: true, sameSite: 'lax', secure } as const;
  // `{ ...base, path, maxAge }` copies base's fields and adds more (spread).
  //   path '/api': the browser sends this cookie only to URLs under /api.
  //   maxAge: lifetime in MILLISECONDS, so seconds * 1000.
  // `res.cookie(name, value, options)` adds a Set-Cookie header to the reply.
  res.cookie('access_token', tokens.accessToken, {
    ...base,
    path: '/api',
    maxAge: ACCESS_LIFETIME_S * 1000,
  });
  // The refresh token is the more powerful one, so it is sent only to
  // /api/auth.
  res.cookie('refresh_token', tokens.refreshToken, {
    ...base,
    path: '/api/auth',
    maxAge: REFRESH_LIFETIME_S * 1000,
  });
}

/** Clears both cookies (spec: `Max-Age=0`), with the paths they were set on. */
// Same name: the browser replaces a cookie only when name and path match.
function clearLoginCookies(res: Response, secure: boolean): void {
  // maxAge 0 = expire now, so the browser deletes the cookie. A cookie is
  // only replaced if name AND path match, hence the same paths as above.
  const base = { httpOnly: true, sameSite: 'lax', secure, maxAge: 0 } as const;
  // An empty value plus maxAge 0 = the browser deletes it.
  res.cookie('access_token', '', { ...base, path: '/api' });
  res.cookie('refresh_token', '', { ...base, path: '/api/auth' });
}

// `export function` so app.ts can mount these routes. `: Router` = returns a
// group of routes.
export function authRoutes(deps: Deps): Router {
  // `Router()` makes an empty group of routes; we add to it below.
  const router = Router();
  // one per app, so each test starts at zero
  // The limiter counts failed logins; it lives as long as this router.
  const loginLimits = createLoginLimits(deps.store);
  const demoLimit = createDemoLimit(deps.store); // D125: 20 per IP per hour
  // POST /api/auth/signup: start a sign-up.
  // `router.post(path, handler)` = answer POST requests to that path.
  // `async (req, res) => ...` = the handler; req = request, res = response.
  router.post('/auth/signup', async (req, res) => {
    // Validate the body (throws 400 on a bad one), then call the service.
    const input = parseBody(SignUpRequest, req.body);
    // `await` waits for the service's answer.
    const result = await signUp(deps, input);
    // The status is 201 (new account) or 200 (new passcode for an old sign-up).
    // `.json({...})` sends the JSON body, and `{ email: result.email }` is
    // an object with one field.
    res.status(result.status).json({ email: result.email });
  });
  // POST /api/auth/verify: check the passcode, then log the user in.
  router.post('/auth/verify', async (req, res) => {
    // Check the body; `input` now has the exact fields of VerifyRequest.
    const input = parseBody(VerifyRequest, req.body);
    // Tokens first, outside the transaction (signing is CPU work); verify
    // then stores the refresh token together with the verified account
    // (D101): a failed token write leaves the account unverified.
    const { record, ...tokens } = await makeLoginTokens(deps, input.email);
    await verifyPasscode(deps, input, record); // throws if wrong
    // Reached only if verification passed: set the cookies.
    setLoginCookies(res, tokens, deps.config.secureCookies);
    res.status(200).json({ email: input.email });
  });
  // POST /api/auth/login: email + password.
  router.post('/auth/login', async (req, res) => {
    // Destructure the two fields straight out of the validated body.
    const { email, password } = parseBody(LoginRequest, req.body);
    // WB-112: a log line (no address in it) if the per-IP key is not the
    // caller's own first address, e.g. Render moved its static-site egress.
    warnIfUntrustedProxy(req.get('X-Forwarded-For'), req.ip);
    // `req.ip` = the caller's IP address (for the per-IP limit); it may be
    // undefined in theory, so `?? 'unknown'` gives a fallback.
    await logIn(deps, loginLimits, email, password, req.ip ?? 'unknown');
    // Logged in already (WB-135): the new cookies replace the old ones, so
    // revoke the old refresh token instead of leaving it valid for 7 days.
    // After logIn, so a wrong password leaves the session alone.
    const old = readCookie(req, 'refresh_token');
    if (old) await revokeRefreshToken(deps, old);
    setLoginCookies(
      res,
      await issueLoginTokens(deps, email),
      deps.config.secureCookies,
    );
    res.status(200).json({ email });
  });
  // POST /api/auth/demo (D125): a new demo account, logged in like a login.
  // No body is read. The Origin check (cross-origin.ts) already ran, so a
  // foreign page cannot make one; `req.ip` keys the per-IP limit (WB-112).
  router.post('/auth/demo', async (req, res) => {
    // WB-112's warning here too: if Render moved its egress, every visitor
    // would share one req.ip, so the 20 per hour would be site-wide.
    warnIfUntrustedProxy(req.get('X-Forwarded-For'), req.ip);
    const email = await startDemo(deps, demoLimit, req.ip ?? 'unknown');
    // Clicked while logged in (WB-126): the new cookies replace the old
    // ones, so revoke the old refresh token instead of leaving it valid
    // for 7 days. After startDemo, so a 429 leaves the session alone.
    const old = readCookie(req, 'refresh_token');
    if (old) await revokeRefreshToken(deps, old);
    setLoginCookies(
      res,
      await issueLoginTokens(deps, email),
      deps.config.secureCookies,
    );
    res.status(200).json({ email });
  });
  // POST /api/auth/refresh: swap a refresh cookie for a new pair of tokens.
  router.post('/auth/refresh', async (req, res) => {
    // useRefreshToken spends the old token (works once) and returns its email.
    // readCookie(...) gives the refresh token text, or undefined.
    const email = await useRefreshToken(deps, readCookie(req, 'refresh_token'));
    setLoginCookies(
      res,
      await issueLoginTokens(deps, email),
      deps.config.secureCookies,
    );
    // 204 = "No Content": success with an empty body. `.end()` sends it.
    res.status(204).end();
  });
  // POST /api/auth/logout: cancel the refresh token and clear the cookies.
  router.post('/auth/logout', async (req, res) => {
    await revokeRefreshToken(deps, readCookie(req, 'refresh_token'));
    clearLoginCookies(res, deps.config.secureCookies);
    res.status(204).end();
  });
  // POST /api/auth/passcode/resend: send a new passcode.
  router.post('/auth/passcode/resend', async (req, res) => {
    // Pull the `email` field out of the checked body.
    const { email } = parseBody(EmailOnly, req.body);
    await resendPasscode(deps, email);
    res.status(204).end();
  });
  // Hand the finished group of routes back to app.ts.
  return router;
}
