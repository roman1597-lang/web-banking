// Login tokens (D5, D32, D83, D94, D95). The access token is a JWT signed
// HS256 with the server secret, 15 minutes, its times from the clock (D81).
// The refresh token is 32 random bytes; the store keeps only its SHA-256,
// so a leaked store holds no usable token.
// (Two tokens: a short-lived ACCESS token proves who you are on each call;
// a long-lived REFRESH token only buys a new access token.)
import { createHash, randomBytes } from 'node:crypto';
// SignJWT = jose's builder for creating (signing) a token; auth.ts uses
// jwtVerify, the matching checker.
import { SignJWT } from 'jose';
import type { Deps } from '../app';
import { ApiError } from '../errors';

// Lifetimes in SECONDS (JWT times are in seconds): 15 min, and 7 days.
export const ACCESS_LIFETIME_S = 15 * 60; // D32
export const REFRESH_LIFETIME_S = 7 * 24 * 60 * 60; // D32

export interface LoginTokens {
  accessToken: string;
  refreshToken: string;
}

// SHA-256 = a one-way hash: easy to compute, impossible to reverse. Storing
// the hash means a stolen database cannot be used to log in.
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function issueLoginTokens(deps: Deps, email: string): Promise<LoginTokens> {
  const now = deps.clock.now();
  // Current time in whole seconds: ms / 1000, rounded down.
  const nowS = Math.floor(now.getTime() / 1000);
  // Build the JWT by chaining calls (a "builder"). `new SignJWT({})` starts
  // with an empty payload; the chain adds the standard claims:
  const accessToken = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' }) // the algorithm; auth.ts insists on it
    .setSubject(email) // `sub`: who the token is about
    .setIssuedAt(nowS) // `iat`: when it was made
    .setExpirationTime(nowS + ACCESS_LIFETIME_S) // `exp`: when it dies
    // `.sign(key)` signs with the secret as bytes (TextEncoder: string -> bytes)
    // and returns the finished token text.
    .sign(new TextEncoder().encode(deps.config.jwtSecret));
  // 32 random bytes as URL-safe text: unguessable. This is the cookie value.
  const refreshToken = randomBytes(32).toString('base64url');
  // Save only the HASH, with the owner and the expiry date.
  await deps.store.putRefreshToken({
    hash: hashRefreshToken(refreshToken),
    email,
    expiresAt: new Date(now.getTime() + REFRESH_LIFETIME_S * 1000),
  });
  return { accessToken, refreshToken };
}

/** Spends a refresh token (D32: each works once) and returns its email;
 * 401 when it is missing, unknown, already used or expired. */
export async function useRefreshToken(deps: Deps, token: string | undefined): Promise<string> {
  // No cookie -> nothing to look up. Otherwise take (fetch and delete) it by hash.
  const stored = token ? await deps.store.takeRefreshToken(hashRefreshToken(token)) : undefined;
  // `<=` so a token expiring exactly now counts as expired.
  if (!stored || stored.expiresAt.getTime() <= deps.clock.now().getTime()) {
    throw new ApiError(401, 'INVALID_REFRESH', 'Log in again.');
  }
  return stored.email;
}

/** Logout (D32): cancels the refresh token on the server, whether or not it
 * still works; 401 when no refresh cookie came. */
export async function revokeRefreshToken(deps: Deps, token: string | undefined): Promise<void> {
  if (!token) throw new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.');
  // Taking it deletes it; the returned value is ignored.
  await deps.store.takeRefreshToken(hashRefreshToken(token));
}
