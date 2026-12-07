// "Try the demo" (D125): the Login button and a demo session's Transfer
// page. Run once:  npx vitest run --config vitest.pages.config.ts
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Route } from 'react-router';
import { RequireLogin } from '../auth/RequireLogin';
import { Login } from './Login';
import { Transfer } from './Transfer';
import { type Answer, fakeFetch, renderAt } from '../test-utils';

afterEach(cleanup);

const DEMO = 'demo-3f2b8c1e6d4a4f7e@example.com';
const RECEIVER = 'demo-receiver@example.com';

const routes = (
  <>
    <Route path="/login" element={<Login />} />
    <Route path="/transfer" element={<RequireLogin><Transfer /></RequireLogin>} />
    <Route path="/dashboard" element={<p>DASHBOARD</p>} />
  </>
);
const DEMO_ACCOUNT: Answer = {
  status: 200,
  body: { email: DEMO, phone: '+972500000000', balanceAgorot: 523000, transactions: [], demo: true },
};
// WB-126 R11: a demo has no password, so "Log in again." would mislead.
const DEMO_ENDED = 'Your demo ended. Try the demo again for a new one.';
const clickDemo = () => fireEvent.click(screen.getByRole('button', { name: 'Try the demo' }));

describe('Try the demo', () => {
  it('200: POST /auth/demo with no body, then the dashboard', async () => {
    const calls = fakeFetch([{ status: 200, body: { email: DEMO } }]);
    renderAt('/login', routes);
    clickDemo();
    expect(await screen.findByText('DASHBOARD')).toBeTruthy();
    expect(calls[0]?.url).toMatch(/\/api\/auth\/demo$/);
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.body).toBeUndefined();
  });

  it('429 TOO_MANY_DEMOS: the banner and the wait in minutes', async () => {
    fakeFetch([
      {
        status: 429,
        body: { code: 'TOO_MANY_DEMOS', message: 'x' },
        headers: { 'Retry-After': '3600' },
      },
    ]);
    renderAt('/login', routes);
    clickDemo();
    expect(
      await screen.findByText('Too many demo logins from this network. Try again later.'),
    ).toBeTruthy();
    expect(screen.getByText('You can try again in 60 minutes.')).toBeTruthy();
  });

  it('a demo session opens Transfer with the demo receiver filled in', async () => {
    const calls = fakeFetch([
      DEMO_ACCOUNT,
      {
        status: 201,
        body: { id: 't1', amountAgorot: -1050, counterpartyEmail: RECEIVER, createdAt: '2026-11-26T09:30:00Z' },
      },
    ]);
    renderAt('/transfer', routes);
    const to = (await screen.findByLabelText('To (email)')) as HTMLInputElement;
    expect(to.value).toBe(RECEIVER);
    expect(screen.getByText(`Demo accounts send only to ${RECEIVER}`)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount (₪)'), { target: { value: '10.50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Transfer done')).toBeTruthy();
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({ toEmail: RECEIVER, amountAgorot: 1050 });
  });

  it('422 DEMO_RECEIVER_ONLY: the text under "To (email)", no banner', async () => {
    fakeFetch([DEMO_ACCOUNT, { status: 422, body: { code: 'DEMO_RECEIVER_ONLY', message: 'x' } }]);
    renderAt('/transfer', routes);
    fireEvent.change(await screen.findByLabelText('To (email)'), {
      target: { value: 'noa@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Amount (₪)'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(
      await screen.findByText(`A demo account can send only to a demo account, such as ${RECEIVER}.`),
    ).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a demo whose 24 hours ended: Send goes to Login with the demo text', async () => {
    fakeFetch([
      DEMO_ACCOUNT,
      { status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } },
      { status: 401, body: { code: 'INVALID_REFRESH', message: 'x' } },
      { status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } }, // the one retry
    ]);
    renderAt('/transfer', routes);
    fireEvent.change(await screen.findByLabelText('Amount (₪)'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(DEMO_ENDED)).toBeTruthy();
    expect(screen.queryByText('Log in again.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try the demo' })).toBeTruthy();
  });
});
