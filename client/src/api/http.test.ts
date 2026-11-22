// The fetch wrapper: relative /api URLs (D7), errors by `code` (never by
// `message`), and a 401 renewed by one shared refresh, then retried once.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, SessionEnded, api, resetRefreshForTests } from './http';

// A fake `fetch`: each call takes the next queued answer and is recorded.
type Answer = { status: number; body?: unknown; headers?: Record<string, string> };
let queue: Answer[];
let calls: { url: string; init: RequestInit }[];
beforeEach(() => {
  queue = [];
  calls = [];
  resetRefreshForTests();
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = queue.shift() ?? { status: 500 };
    return new Response(
      next.body === undefined ? null : JSON.stringify(next.body),
      {
        status: next.status,
        headers: { 'Content-Type': 'application/json', ...next.headers },
      },
    );
  });
});
const paths = () => calls.map((c) => `${c.init.method ?? 'GET'} ${c.url}`);

describe('api()', () => {
  it('200: the JSON body, from a relative /api URL with a JSON body sent', async () => {
    queue.push({ status: 201, body: { id: 't1' } });
    const body = await api('/transfers', { method: 'POST', json: { a: 1 } });
    expect(body).toEqual({ id: 't1' });
    expect(paths()).toEqual(['POST /api/transfers']);
    expect(calls[0]?.init.body).toBe('{"a":1}');
  });

  it('an error answer throws ApiError with status, code and details', async () => {
    const details = [{ field: 'amountAgorot', message: 'Too small' }];
    queue.push({
      status: 400,
      body: { code: 'VALIDATION_FAILED', message: 'Some fields are invalid.', details },
    });
    const err = await api('/transfers', { method: 'POST', json: {} }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, code: 'VALIDATION_FAILED', details });
  });

  it('a 429 carries its Retry-After seconds (D10)', async () => {
    queue.push({
      status: 429,
      body: { code: 'TOO_MANY_ATTEMPTS', message: 'x' },
      headers: { 'Retry-After': '540' },
    });
    const err = await api('/auth/login', { method: 'POST', json: {} }).catch((e) => e);
    expect(err).toMatchObject({ status: 429, retryAfterSeconds: 540 });
  });

  it('401: one refresh, then the request again; two 401s at once share it', async () => {
    // Both requests fail, one refresh (204) runs, both retries succeed.
    queue.push({ status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } });
    queue.push({ status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } });
    queue.push({ status: 204 });
    queue.push({ status: 200, body: { n: 1 } });
    queue.push({ status: 200, body: { n: 1 } });
    const [a, b] = await Promise.all([api('/account'), api('/account')]);
    expect([a, b]).toEqual([{ n: 1 }, { n: 1 }]);
    expect(paths().filter((p) => p === 'POST /api/auth/refresh')).toHaveLength(1);
  });

  it('401 after a failed refresh throws SessionEnded; no endless loop', async () => {
    queue.push({ status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } });
    queue.push({ status: 401, body: { code: 'INVALID_REFRESH', message: 'Log in again.' } });
    await expect(api('/account')).rejects.toBeInstanceOf(SessionEnded);
    expect(paths()).toEqual(['GET /api/account', 'POST /api/auth/refresh']);
  });

  it('a 401 from /auth/login is the answer, not a reason to refresh', async () => {
    queue.push({ status: 401, body: { code: 'INVALID_CREDENTIALS', message: 'x' } });
    const err = await api('/auth/login', { method: 'POST', json: {} }).catch((e) => e);
    expect(err).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect(paths()).toEqual(['POST /api/auth/login']);
  });
});
