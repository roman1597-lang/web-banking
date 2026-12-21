// The route table (App.tsx). Each guarded page asks GET /api/account when
// it opens (the cookie is httpOnly), so the Dashboard shows a transfer
// just made on the Transfer page. Found by the E2E run (D8). Run once (D109).
// The front door, `/`: a new visitor gets Login with no "Log in again."
// (seen live 2026-11-26: a first visit said the session had ended).
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { appRoutes } from './App';
import { type Answer, fakeFetch, renderAt } from './test-utils';

afterEach(cleanup);

const ROW = {
  id: 't1',
  amountAgorot: -1050,
  counterpartyEmail: 'receiver@example.com',
  createdAt: '2026-11-21T09:30:00Z',
};
const account = (balanceAgorot: number, transactions: object[]): Answer => ({
  status: 200,
  body: { email: 'sender@example.com', phone: '+972501234567', balanceAgorot, transactions },
});

it('Dashboard -> Transfer -> Dashboard: each page asks for the account again', async () => {
  const calls = fakeFetch([
    account(523000, []), // the Dashboard opens
    account(523000, []), // the Transfer page opens
    { status: 201, body: ROW },
    account(521950, [ROW]), // the Dashboard again: new balance, new row
  ]);
  renderAt('/dashboard', appRoutes);
  expect(await screen.findByText('No transactions yet')).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'Send money' }));
  fireEvent.change(await screen.findByLabelText('To (email)'), {
    target: { value: 'receiver@example.com' },
  });
  const accountCalls = () => calls.filter((c) => c.url === '/api/account');
  expect(accountCalls()).toHaveLength(2); // the Transfer page asked too
  fireEvent.change(screen.getByLabelText('Amount (₪)'), { target: { value: '10.50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  // The form has a "Back to dashboard" too: wait for the done view first.
  expect(await screen.findByText('Transfer done')).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'Back to dashboard' }));
  expect(await screen.findByText('₪5,219.50')).toBeTruthy();
  expect(screen.getByText('receiver@example.com')).toBeTruthy();
  expect(accountCalls()).toHaveLength(3);
});

it('Dashboard -> Talk to support; the topics, and no call yet (D207)', async () => {
  const calls = fakeFetch([account(523000, []), account(523000, [])]);
  renderAt('/dashboard', appRoutes);
  await screen.findByText('No transactions yet'); // loaded, not the skeleton
  fireEvent.click(screen.getByRole('link', { name: 'Talk to support' }));
  expect(await screen.findByLabelText('What is it about?')).toBeTruthy();
  expect(calls.some((c) => c.url === '/api/calls')).toBe(false);
});

it('the mailed link opens with no login, and with no chat button over the call (D205)', () => {
  const calls = fakeFetch([]);
  renderAt('/call', appRoutes);
  expect(screen.getByRole('heading', { name: 'Support call' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /chat/i })).toBeNull();
  expect(calls).toHaveLength(0);
});

// No login cookie: the account call is 401, and so is the refresh, and so
// is the one retry after it (another tab might have refreshed, WB-134).
const signedOut = (): Answer[] => [
  { status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } },
  { status: 401, body: { code: 'INVALID_REFRESH', message: 'x' } },
  { status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } },
];

describe('the front door', () => {
  it.each(['/', '/no-such-page'])(
    'a new visitor at %s gets Login with no "Log in again."',
    async (url) => {
      fakeFetch(signedOut());
      renderAt(url, appRoutes);
      expect(await screen.findByRole('button', { name: 'Log in' })).toBeTruthy();
      expect(screen.queryByText('Log in again.')).toBeNull();
    },
  );

  it('a logged-in visitor at / goes on to the Dashboard', async () => {
    // One account call at the door, one when the Dashboard opens.
    const calls = fakeFetch([account(523000, []), account(523000, [])]);
    renderAt('/', appRoutes);
    expect(await screen.findByText('No transactions yet')).toBeTruthy();
    expect(calls.filter((c) => c.url === '/api/account')).toHaveLength(2);
  });

  it('a session that ends on the Dashboard still says "Log in again."', async () => {
    fakeFetch(signedOut());
    renderAt('/dashboard', appRoutes);
    expect(await screen.findByText('Log in again.')).toBeTruthy();
  });
});
