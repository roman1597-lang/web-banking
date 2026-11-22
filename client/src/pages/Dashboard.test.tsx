// Dashboard (rows 3a-3c, 5c; docs/design.md, dashboard.svg boards 1-4).
// Run once (D109):  npx vitest run --config vitest.pages.config.ts
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Route } from 'react-router';
import { formatWhen } from '../api/dates';
import { RequireLogin } from '../auth/RequireLogin';
import { Dashboard, DashboardSkeleton } from './Dashboard';
import { fakeFetch, renderAt } from '../test-utils';

afterEach(cleanup);

const routes = (
  <>
    <Route
      path="/dashboard"
      element={
        <RequireLogin loading={<DashboardSkeleton />}>
          <Dashboard />
        </RequireLogin>
      }
    />
    <Route path="/transfer" element={<p>TRANSFER</p>} />
  </>
);

const ROWS = [
  { id: 't3', amountAgorot: -1050, counterpartyEmail: 'receiver@example.com', createdAt: '2026-11-21T09:30:00Z' },
  { id: 't2', amountAgorot: 25000, counterpartyEmail: 'noa@example.com', createdAt: '2026-11-20T18:05:00Z' },
  { id: 't1', amountAgorot: 120000, counterpartyEmail: 'avi@example.com', createdAt: '2026-11-19T12:40:00Z' },
];
const account = (transactions: object[], balanceAgorot = 523000) => ({
  status: 200,
  body: { email: 'sender@example.com', phone: '+972501234567', balanceAgorot, transactions },
});

describe('Dashboard', () => {
  it('200: the balance and the rows in the order sent (newest first, D10)', async () => {
    fakeFetch([account(ROWS)]);
    renderAt('/dashboard', routes);
    expect(await screen.findByText('₪5,230.00')).toBeTruthy();
    expect(screen.getByText('sender@example.com')).toBeTruthy(); // app bar
    const rows = screen.getAllByRole('row').slice(1); // after the header row
    const cells = rows.map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));
    expect(cells).toEqual([
      [formatWhen(ROWS[0]!.createdAt), 'receiver@example.com', '-₪10.50'],
      [formatWhen(ROWS[1]!.createdAt), 'noa@example.com', '+₪250.00'],
      [formatWhen(ROWS[2]!.createdAt), 'avi@example.com', '+₪1,200.00'],
    ]);
  });

  it('empty: "No transactions yet", and no table', async () => {
    fakeFetch([account([], 420000)]);
    renderAt('/dashboard', routes);
    expect(await screen.findByText('No transactions yet')).toBeTruthy();
    expect(screen.getByText('₪4,200.00')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('loading: skeletons in the page frame, no amounts yet', () => {
    vi.stubGlobal('fetch', () => new Promise(() => {})); // never answers
    renderAt('/dashboard', routes);
    expect(screen.getByLabelText('Loading')).toBeTruthy();
    expect(screen.getByText('Balance')).toBeTruthy();
    expect(screen.getByText('Recent transactions')).toBeTruthy();
    expect(screen.queryByText(/₪/)).toBeNull();
  });

  it('500: the banner with Retry; Retry asks again and shows the account', async () => {
    const calls = fakeFetch([
      { status: 500, body: { code: 'INTERNAL_ERROR', message: 'x' } },
      account(ROWS),
    ]);
    renderAt('/dashboard', routes);
    expect(await screen.findByText('Something went wrong on our side.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('₪5,230.00')).toBeTruthy();
    expect(calls.map((c) => c.url)).toEqual(['/api/account', '/api/account']);
  });

  it('"Send money" opens the transfer page', async () => {
    fakeFetch([account(ROWS)]);
    renderAt('/dashboard', routes);
    // Wait for the account: the skeleton has a "Send money" too, and a
    // click on it lands on a node React is about to replace.
    await screen.findByText('₪5,230.00');
    fireEvent.click(screen.getByRole('link', { name: 'Send money' }));
    expect(await screen.findByText('TRANSFER')).toBeTruthy();
  });
});
