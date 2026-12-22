// The route table (App.tsx). Each guarded page asks GET /api/account when
// it opens (the cookie is httpOnly), so the Dashboard shows a transfer
// just made on the Transfer page. Found by the E2E run (D8). Run once (D109).
// The front door, `/`: a new visitor gets Login with no "Log in again."
// (seen live 2026-11-26: a first visit said the session had ended).
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Link, MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { appRoutes } from './App';
import { type Answer, fakeFetch, renderAt } from './test-utils';
import { STORAGE_KEY } from './theme/mode';
import { ThemeModeProvider } from './theme/ThemeMode';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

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

it('nothing covers a call: no chat button and no Y2K pop-ups until the customer leaves', async () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  const call = { callId: 'c1', appId: 'app', room: 'r1', token: 'a.b.c', answerWithinSeconds: 900 };
  fakeFetch([account(523000, []), { status: 201, body: call }]);
  render(
    <ThemeModeProvider>
      <MemoryRouter initialEntries={['/support']}>
        <Routes>{appRoutes}</Routes>
      </MemoryRouter>
    </ThemeModeProvider>,
  );
  const chat = () => screen.queryByRole('button', { name: 'Chat' });
  const popUp = () => screen.queryByRole('complementary', { name: 'Pop-up ad' });
  fireEvent.change(await screen.findByLabelText('What is it about?'), { target: { value: 'other' } });
  expect(chat()).toBeTruthy();
  expect(popUp()).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Talk to support' }));
  const leave = await screen.findByRole('button', { name: 'Leave the call' });
  expect(chat()).toBeNull();
  expect(popUp()).toBeNull();
  fireEvent.click(leave);
  await screen.findByRole('button', { name: 'Go back' });
  expect(chat()).toBeTruthy();
  expect(popUp()).toBeTruthy();
});

it('the mailed link: no login asked, and the chat button goes (D205)', () => {
  const calls = fakeFetch([]);
  // A visitor on Login has the chat; the link opens in the same app.
  const around = (
    <Route element={<><Link to="/call#example-code">MAIL</Link><Outlet /></>}>{appRoutes}</Route>
  );
  renderAt('/login', around);
  expect(screen.getByRole('button', { name: 'Chat' })).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'MAIL' }));
  expect(screen.getByRole('heading', { name: 'Support call' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Join' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Chat' })).toBeNull();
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
