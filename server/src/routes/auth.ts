// Auth routes (spec tag Auth). Each route parses its body, calls its service
// and sends the result; errors go to the one error handler (D9).
import { type Response, Router } from 'express';
import type { Deps } from '../app';
import { readCookie } from '../cookies';
import { createLoginLimits, logIn } from '../services/login';
import { resendPasscode } from '../services/resend';
import { signUp } from '../services/signup';
import { ACCESS_LIFETIME_S, issueLoginTokens, type LoginTokens, REFRESH_LIFETIME_S, revokeRefreshToken, useRefreshToken } from '../services/tokens';
import { verifyPasscode } from '../services/verify';
import { EmailOnly, LoginRequest, parseBody, SignUpRequest, VerifyRequest } from '../validation';

/** Both login cookies (D5, D32): httpOnly and SameSite=Lax set explicitly;
 * the refresh cookie goes only to /api/auth; Secure once on HTTPS. */
function setLoginCookies(res: Response, tokens: LoginTokens, secure: boolean): void {
  const base = { httpOnly: true, sameSite: 'lax', secure } as const;
  res.cookie('access_token', tokens.accessToken, { ...base, path: '/api', maxAge: ACCESS_LIFETIME_S * 1000 });
  res.cookie('refresh_token', tokens.refreshToken, { ...base, path: '/api/auth', maxAge: REFRESH_LIFETIME_S * 1000 });
}

/** Clears both cookies (spec: `Max-Age=0`), with the paths they were set on. */
function clearLoginCookies(res: Response, secure: boolean): void {
  const base = { httpOnly: true, sameSite: 'lax', secure, maxAge: 0 } as const;
  res.cookie('access_token', '', { ...base, path: '/api' });
  res.cookie('refresh_token', '', { ...base, path: '/api/auth' });
}

export function authRoutes(deps: Deps): Router {
  const router = Router();
  const loginLimits = createLoginLimits(); // one per app, so each test starts at zero
  router.post('/auth/signup', async (req, res) => {
    const input = parseBody(SignUpRequest, req.body);
    const result = await signUp(deps, input);
    res.status(result.status).json({ email: result.email });
  });
  router.post('/auth/verify', async (req, res) => {
    const input = parseBody(VerifyRequest, req.body);
    await verifyPasscode(deps, input);
    setLoginCookies(res, await issueLoginTokens(deps, input.email), deps.config.secureCookies);
    res.status(200).json({ email: input.email });
  });
  router.post('/auth/login', async (req, res) => {
    const { email, password } = parseBody(LoginRequest, req.body);
    await logIn(deps, loginLimits, email, password, req.ip ?? 'unknown');
    setLoginCookies(res, await issueLoginTokens(deps, email), deps.config.secureCookies);
    res.status(200).json({ email });
  });
  router.post('/auth/refresh', async (req, res) => {
    const email = await useRefreshToken(deps, readCookie(req, 'refresh_token'));
    setLoginCookies(res, await issueLoginTokens(deps, email), deps.config.secureCookies);
    res.status(204).end();
  });
  router.post('/auth/logout', async (req, res) => {
    await revokeRefreshToken(deps, readCookie(req, 'refresh_token'));
    clearLoginCookies(res, deps.config.secureCookies);
    res.status(204).end();
  });
  router.post('/auth/passcode/resend', async (req, res) => {
    const { email } = parseBody(EmailOnly, req.body);
    await resendPasscode(deps, email);
    res.status(204).end();
  });
  return router;
}
