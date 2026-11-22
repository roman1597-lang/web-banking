// The route table (App.tsx). Each guarded page asks GET /api/account when
// it opens (the cookie is httpOnly), so the Dashboard shows a transfer
// just made on the Transfer page. Found by the E2E run (D8). Run once (D109).
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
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
