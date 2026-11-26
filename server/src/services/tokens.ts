// Login tokens (D5, D32, D83, D94, D95). The access token is a JWT signed
// HS256 with the server secret, 15 minutes, its times from the clock (D81).
// The refresh token is 32 random bytes; the store keeps only its SHA-256,
// so a leaked store holds no usable token.
// (Two tokens: a short-lived ACCESS token proves who you are on each call;
// a long-lived REFRESH token only buys a new access token.)
// `createHash` = make a SHA-256 hash; `randomBytes` = secure random bytes.
import { createHash, randomBytes } from 'node:crypto';
// SignJWT = jose's builder for creating (signing) a token; auth.ts uses
// jwtVerify, the matching checker.
import { SignJWT } from 'jose';
import type { Deps } from '../app';
import { ApiError } from '../errors';
import type { RefreshToken } from '../store/store';

// Lifetimes in SECONDS (JWT times are in seconds): 15 min, and 7 days.
// `export const` = other files (routes/auth.ts) read these numbers.
export const ACCESS_LIFETIME_S = 15 * 60; // D32
export const REFRESH_LIFETIME_S = 7 * 24 * 60 * 60; // D32

// The pair of tokens we give the client. `string` = each is plain text.
export interface LoginTokens {
  accessToken: string;
  refreshToken: string;
}

// SHA-256 = a one-way hash: easy to compute, impossible to reverse. Storing
// the hash means a stolen database cannot be used to log in.
// `.update(token)` feeds the text in; `.digest('hex')` returns the hash.
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Makes both tokens for a logged-in user and saves the refresh token's hash.
/** Signs the access token and makes the refresh token, writing nothing:
 * `record` is what the store keeps (verify writes it in its transaction). */
export async function makeLoginTokens(
  deps: Deps,
  email: string,
  // D125: a demo account's end; the refresh token never outlives it.
  until?: Date,
): Promise<LoginTokens & { record: RefreshToken }> {
  // The current moment from our clock.
  const now = deps.clock.now();
  // Current time in whole seconds: ms / 1000, rounded down.
  // `Math.floor` rounds down to a whole number.
  const nowS = Math.floor(now.getTime() / 1000);
  // Build the JWT by chaining calls (a "builder"). `new SignJWT({})` starts
  // with an empty payload; the chain adds the standard claims:
  // `await` waits for the signing to finish.
  const accessToken = await new SignJWT({})
    // the algorithm; auth.ts insists on it
    // The header says which algorithm signed it: HS256.
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(email) // `sub`: who the token is about
    .setIssuedAt(nowS) // `iat`: when it was made
    .setExpirationTime(nowS + ACCESS_LIFETIME_S) // `exp`: when it dies
    // `.sign(key)` signs with the secret as bytes (TextEncoder: string ->
    // bytes)
    // and returns the finished token text.
    .sign(new TextEncoder().encode(deps.config.jwtSecret));
  // 32 random bytes as URL-safe text: unguessable. This is the cookie value.
  // `base64url` = letters, digits, `-` and `_`: safe inside a cookie.
  const refreshToken = randomBytes(32).toString('base64url');
  // Save only the HASH, with the owner and the expiry date.
  // `expiresAt` = now plus the lifetime (seconds * 1000 = milliseconds),
  // or `until` when that comes first (`Math.min` = the smaller number).
  const end = now.getTime() + REFRESH_LIFETIME_S * 1000;
  const record: RefreshToken = {
    hash: hashRefreshToken(refreshToken),
    email,
    expiresAt: new Date(until ? Math.min(end, until.getTime()) : end),
  };
  // Return both tokens; `{ accessToken, refreshToken }` = shorthand for the
  // two `name: name` pairs.
  return { accessToken, refreshToken, record };
}

/** Makes both tokens and stores the refresh token (login, refresh, demo).
 * It reads the account here, so none of those three can skip D125's cap: a
 * demo account's refresh token, rotated or not, ends when the account does.
 * (Verify calls makeLoginTokens directly, uncapped: a demo never verifies.) */
export async function issueLoginTokens(
  deps: Deps,
  email: string,
): Promise<LoginTokens> {
  const account = await deps.store.getAccount(email);
  // Gone = a demo the TTL already deleted, its last refresh token used a
  // moment later (MongoDB's clock can run ahead of ours). Login and demo
  // just made or checked the account, so only a refresh reaches this.
  if (!account) throw new ApiError(401, 'INVALID_REFRESH', 'Log in again.');
  const { record, ...tokens } = await makeLoginTokens(
    deps,
    email,
    account.expiresAt,
  );
  await deps.store.putRefreshToken(record);
  return tokens;
}

/** Spends a refresh token (D32: each works once) and returns its email;
 * 401 when it is missing, unknown, already used or expired. */
// The return type `Promise<string>` = resolves to the email.
export async function useRefreshToken(
  deps: Deps,
  token: string | undefined,
): Promise<string> {
  // No cookie -> nothing to look up. Otherwise take (fetch and delete) it by
  // hash.
  const stored = token
    ? await deps.store.takeRefreshToken(hashRefreshToken(token))
    : undefined;
  // `<=` so a token expiring exactly now counts as expired.
  // `!stored` = not found (or already used, since take() deletes it).
  if (!stored || stored.expiresAt.getTime() <= deps.clock.now().getTime()) {
    throw new ApiError(401, 'INVALID_REFRESH', 'Log in again.');
  }
  // The token is valid: return the email it belongs to.
  return stored.email;
}

/** Logout (D32): cancels the refresh token on the server, whether or not it
 * still works; 401 when no refresh cookie came. */
// `Promise<void>` = resolves with no value.
export async function revokeRefreshToken(
  deps: Deps,
  token: string | undefined,
): Promise<void> {
  // `!token` = no cookie was sent, so refuse.
  if (!token)
    throw new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.');
  // Taking it deletes it; the returned value is ignored.
  await deps.store.takeRefreshToken(hashRefreshToken(token));
}
