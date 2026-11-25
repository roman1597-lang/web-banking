// D111: ads in more places: a "presented by" line, a native ad in each
// card, a balance sponsor, a coupon and a scam pop-up that keeps coming
// back (it replaced the cookie notice: his pick, 2026-11-24, WB-83).
// Classic shows none; no ad enters the balance or the table. Run once
// (D109).
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appRoutes } from '../App';
import { fakeFetch } from '../test-utils';
import { STORAGE_KEY } from './mode';
import { AD_SECONDS } from './motion';
import { SCAMS } from './scams';
import { BALANCE_SPONSOR, COUPON, PRESENTED_BY, nativeFor } from './sponsors';
import { ThemeModeProvider } from './ThemeMode';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderAt(url: string) {
  render(
    <ThemeModeProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>{appRoutes}</Routes>
      </MemoryRouter>
    </ThemeModeProvider>,
  );
}

const row = {
  id: 't1',
  amountAgorot: -1050,
  counterpartyEmail: 'receiver@example.com',
  createdAt: '2026-11-21T09:30:00Z',
};
const account = {
  status: 200,
  body: { email: 'sender@example.com', phone: '+972501234567', balanceAgorot: 523000, transactions: [row] },
};

it('classic Login shows no sponsored content', () => {
  renderAt('/login');
  expect(screen.queryByText(PRESENTED_BY)).toBeNull();
  expect(screen.queryByText(nativeFor('Log in').title)).toBeNull();
  expect(screen.queryByRole('complementary', { name: 'Scam ad' })).toBeNull();
});

it('Y2K Login: sponsor line, native ad, coupon, and a scam pop-up that comes back', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  renderAt('/login');
  expect(screen.getByText(PRESENTED_BY)).toBeTruthy();
  expect(screen.getByText(nativeFor('Log in').title)).toBeTruthy();
  expect(screen.getByText(new RegExp(COUPON.title))).toBeTruthy();
  expect(screen.queryByRole('complementary', { name: 'Cookie notice ad' })).toBeNull(); // replaced
  const scam = () => within(screen.getByRole('complementary', { name: 'Scam ad' }));
  const [first, second] = [SCAMS[0]!, SCAMS[1]!];
  expect(scam().getByText(first.title)).toBeTruthy();
  // His limits: nothing to type, nowhere to go, and two buttons only. A
  // DOM query, not roles: a password or checkbox input is no "textbox".
  const fields = 'input, textarea, select, a, [contenteditable]';
  expect(screen.getByRole('complementary', { name: 'Scam ad' }).querySelector(fields)).toBeNull();
  expect(scam().getAllByRole('button')).toHaveLength(2); // the bait and the [X]
  // The bait plays the joke: the catch replaces the pitch.
  fireEvent.click(scam().getByRole('button', { name: first.bait }));
  expect(scam().getByText(first.reveal)).toBeTruthy();
  expect(scam().queryByText(first.body)).toBeNull();
  fireEvent.click(scam().getByRole('button', { name: 'Close scam ad' }));
  expect(screen.queryByRole('complementary', { name: 'Scam ad' })).toBeNull();
  act(() => vi.advanceTimersByTime(AD_SECONDS.comeback * 1000));
  expect(scam().getByText(second.title)).toBeTruthy(); // the next scam
  expect(scam().getByRole('button', { name: second.bait })).toBeTruthy(); // at its pitch again
  expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
});

it('Y2K Dashboard: sponsors around the money, never inside it', async () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeFetch([account]);
  renderAt('/dashboard');
  expect(await screen.findByText('₪5,230.00')).toBeTruthy();
  expect(screen.getByText(BALANCE_SPONSOR)).toBeTruthy();
  expect(screen.getByText(nativeFor('Dashboard').title)).toBeTruthy();
  const table = screen.getByRole('table');
  expect(within(table).getAllByRole('row')).toHaveLength(2); // header + the one real row
  expect(within(table).queryByText(nativeFor('Dashboard').title)).toBeNull();
});

it('Y2K Transfer: a native ad under the same form', async () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeFetch([account]);
  renderAt('/transfer');
  expect(await screen.findByLabelText('To (email)')).toBeTruthy();
  expect(screen.getByText(nativeFor('Send money').title)).toBeTruthy();
});
