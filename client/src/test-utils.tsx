// Helpers for the page tests (D109): a fake fetch with queued answers,
// and a render inside a router at a given URL.
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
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
