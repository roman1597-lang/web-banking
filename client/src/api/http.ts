// The client's one way to call the API. Deployed (D126), the site is one
// origin: the static site forwards /api/* to the API, so every call is a
// relative /api URL and VITE_API_BASE_URL is unset; in development the
// Vite proxy does the same. Set, it prefixes every call (the local E2E's
// two origins, D7), and `credentials: 'include'` sends the httpOnly login
// cookies there too.
import type { components } from './schema';

/** The API's origin, or '' for relative URLs. Read per call, so a test can
 * stub it; in a build, Vite has already replaced it with the text. */
export function apiBase(): string {
  return import.meta.env.VITE_API_BASE_URL ?? '';
}

type ErrorBody = components['schemas']['Error'];

/** An error answer: switch on `code` (and `details[].field`), never on
 * the server's message (D105). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ErrorBody['details'];
  /** A 429's `Retry-After` header: seconds until a new try is allowed. */
  readonly retryAfterSeconds?: number;
  constructor(
    status: number,
    code: string,
    details?: ErrorBody['details'],
    retryAfterSeconds?: number,
  ) {
    super(`${status} ${code}`);
    this.status = status;
    this.code = code;
    // Set only when present, so the fields are absent, not undefined.
    if (details !== undefined) this.details = details;
    if (retryAfterSeconds !== undefined)
      this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** The refresh failed: the session is over, so the page goes to Login
 * with "Log in again." (INVALID_REFRESH). */
export class SessionEnded extends Error {}

// One refresh in flight at a time. The refresh token works once (D32,
// D95): two parallel refreshes would log the user out, so every 401 that
// arrives while one runs waits for that same promise.
let refreshing: Promise<boolean> | null = null;

function refreshOnce(): Promise<boolean> {
  refreshing ??= fetch(`${apiBase()}/api/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
  })
    .then((res) => res.ok)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** POST /auth/refresh, shared with any refresh already running; true
 * when it worked. The notices socket (D133) calls it before reconnecting. */
export function refreshSession(): Promise<boolean> {
  return refreshOnce();
}

/** Tests only: forget a refresh left over from another test. */
export function resetRefreshForTests(): void {
  refreshing = null;
}

interface Options {
  method?: string;
  json?: unknown; // the request body, sent as JSON
  headers?: Record<string, string>;
}

function send(path: string, options: Options): Promise<Response> {
  const { method, json, headers } = options;
  return fetch(`${apiBase()}/api${path}`, {
    method,
    credentials: 'include',
    headers: {
      ...(json === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
}

async function read<T>(res: Response): Promise<T> {
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
  // An error body is `{ code, message, details? }`; anything else is a 500.
  const body = (await res.json().catch(() => null)) as ErrorBody | null;
  const retryAfter = Number(res.headers.get('Retry-After') ?? Number.NaN);
  throw new ApiError(
    res.status,
    body?.code ?? 'INTERNAL_ERROR',
    body?.details,
    Number.isInteger(retryAfter) ? retryAfter : undefined,
  );
}

/** Calls `/api<path>`. A 401 outside /auth/ means the access token ran
 * out (15 min): refresh once, retry once, else SessionEnded. */
export async function api<T = unknown>(
  path: string,
  options: Options = {},
): Promise<T> {
  const res = await send(path, options);
  // /auth/ answers its own 401s (a wrong password is not an expired token).
  if (res.status !== 401 || path.startsWith('/auth/')) return read<T>(res);
  // Retry even when this refresh failed: another tab may have spent the
  // single-use token first (D32), and its new cookies are in the shared
  // jar. A real logout still ends below, after one extra request.
  await refreshOnce();
  const again = await send(path, options);
  if (again.status === 401) throw new SessionEnded();
  return read<T>(again);
}
