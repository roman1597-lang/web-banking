// Helpers for the page tests (D109): a fake fetch with queued answers,
// and a render inside a router at a given URL.
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Routes } from 'react-router';
import { vi } from 'vitest';
import { resetRefreshForTests } from './api/http';

export type Answer = {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
};

/** Replaces `fetch`: each call takes the next answer; returns the calls. */
export function fakeFetch(answers: Answer[]) {
  resetRefreshForTests();
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const next = answers.shift() ?? { status: 500 };
    return new Response(
      next.body === undefined ? null : JSON.stringify(next.body),
      {
        status: next.status,
        headers: { 'Content-Type': 'application/json', ...next.headers },
      },
    );
  });
  return calls;
}

/** Renders `routes` at `url`; `state` is the navigation state. */
export function renderAt(url: string, routes: ReactNode, state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: url, state }]}>
      <Routes>{routes}</Routes>
    </MemoryRouter>,
  );
}

/** A fake API's reply: a status and a JSON body, now or later. */
export type Reply = [status: number, body?: unknown] | Promise<[number, unknown]>;

/** GET /account's reply. */
export const account = (email: string, demo = false): Reply => [
  200,
  { email, phone: '+972501234567', balanceAgorot: 0, transactions: [], demo },
];

/** A saved chat of questions with these texts. */
export const chatOf = (...texts: string[]): Reply => [
  200,
  { turns: texts.map((content, i) => ({ id: String(i), role: 'user', content, createdAt: '' })) },
];
/** No valid login. */
export const out: Reply = [401, { code: 'NOT_LOGGED_IN', message: 'x' }];

/** Answers by request ("POST /chat"), whatever the order; anything else is
 * a 500. `replies` can be changed during a test. */
export function fakeApi(replies: Record<string, Reply>) {
  resetRefreshForTests();
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const call = `${init.method ?? 'GET'} ${url.replace('/api', '')}`;
    calls.push(call);
    const [status, body] = await (replies[call] ?? [500]);
    return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status });
  });
  return { calls, replies };
}
