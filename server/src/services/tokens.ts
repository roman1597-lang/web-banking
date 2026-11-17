// Login tokens (D5, D32, D83, D94, D95). The access token is a JWT signed
// HS256 with the server secret, 15 minutes, its times from the clock (D81).
// The refresh token is 32 random bytes; the store keeps only its SHA-256,
// so a leaked store holds no usable token.
import { createHash, randomBytes } from 'node:crypto';
import { SignJWT } from 'jose';
import type { Deps } from '../app';
import { ApiError } from '../errors';

export const ACCESS_LIFETIME_S = 15 * 60; // D32
export const REFRESH_LIFETIME_S = 7 * 24 * 60 * 60; // D32

export interface LoginTokens {
  accessToken: string;
  refreshToken: string;
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function issueLoginTokens(deps: Deps, email: string): Promise<LoginTokens> {
  const now = deps.clock.now();
  const nowS = Math.floor(now.getTime() / 1000);
  const accessToken = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(email)
    .setIssuedAt(nowS)
    .setExpirationTime(nowS + ACCESS_LIFETIME_S)
    .sign(new TextEncoder().encode(deps.config.jwtSecret));
  const refreshToken = randomBytes(32).toString('base64url');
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
  const stored = token ? await deps.store.takeRefreshToken(hashRefreshToken(token)) : undefined;
  if (!stored || stored.expiresAt.getTime() <= deps.clock.now().getTime()) {
    throw new ApiError(401, 'INVALID_REFRESH', 'Log in again.');
  }
  return stored.email;
}

/** Logout (D32): cancels the refresh token on the server, whether or not it
 * still works; 401 when no refresh cookie came. */
export async function revokeRefreshToken(deps: Deps, token: string | undefined): Promise<void> {
  if (!token) throw new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.');
  await deps.store.takeRefreshToken(hashRefreshToken(token));
}
