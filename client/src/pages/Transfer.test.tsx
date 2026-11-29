// Money Transfer (rows 5a-5c; docs/design.md, transfer.svg boards 1-8;
// D64). Run once (D109):  npx vitest run --config vitest.pages.config.ts
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Route } from 'react-router';
import { formatWhen } from '../api/dates';
import { RequireLogin } from '../auth/RequireLogin';
import { Transfer } from './Transfer';
import { type Answer, fakeFetch, renderAt } from '../test-utils';

afterEach(cleanup);

const routes = (
  <>
    <Route path="/transfer" element={<RequireLogin><Transfer /></RequireLogin>} />
    <Route path="/dashboard" element={<p>DASHBOARD</p>} />
    <Route path="/login" element={<p>LOGIN</p>} />
  </>
);
const ACCOUNT: Answer = {
  status: 200,
  body: { email: 'sender@example.com', phone: '+972501234567', balanceAgorot: 523000, transactions: [] },
};
const CREATED = '2026-11-21T09:30:00Z';
const DONE: Answer = {
  status: 201,
  body: { id: 't9', amountAgorot: -1050, counterpartyEmail: 'receiver@example.com', createdAt: CREATED },
};
const fail = (status: number, code: string, extra: object = {}): Answer => ({
  status,
  body: { code, message: 'server text, never shown', ...extra },
});
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const send = (to = 'receiver@example.com', amount = '10.50') => {
  type('To (email)', to);
  type('Amount (₪)', amount);
  click('Send');
};
type Call = { init: RequestInit };
const key = (c?: Call) => new Headers(c?.init.headers).get('Idempotency-Key');
const body = (c?: Call) => JSON.parse(String(c?.init.body));
const OOPS = 'Something went wrong on our side.';

async function open(answers: Answer[]) {
  const calls = fakeFetch([ACCOUNT, ...answers]); // the guard asks first
  renderAt('/transfer', routes);
  await screen.findByLabelText('To (email)');
  return calls;
}

describe('Money Transfer', () => {
  it('201: agorot and a fresh key per transfer; "Transfer done" with the row', async () => {
    const calls = await open([DONE, DONE]);
    send();
    expect(await screen.findByText('Transfer done')).toBeTruthy();
    expect(body(calls[1])).toEqual({ toEmail: 'receiver@example.com', amountAgorot: 1050 });
    expect(key(calls[1])).toMatch(/^[0-9a-f-]{36}$/);
    for (const text of [formatWhen(CREATED), 'receiver@example.com', '-₪10.50'])
      expect(screen.getByText(text)).toBeTruthy();
    click('Send another');
    send();
    expect(await screen.findByText('Transfer done')).toBeTruthy();
    expect(key(calls[2])).not.toBe(key(calls[1]));
  });

  it('500: Retry resends the same key and body (D64); an edited form gets a new key', async () => {
    const calls = await open([fail(500, 'INTERNAL_ERROR'), fail(500, 'INTERNAL_ERROR'), DONE]);
    send();
    expect(await screen.findByText(OOPS)).toBeTruthy();
    click('Retry');
    await vi.waitFor(() => expect(calls).toHaveLength(3));
    expect(key(calls[2])).toBe(key(calls[1]));
    expect(body(calls[2])).toEqual(body(calls[1]));
    // Wait for Retry's 500 to land: until then the form is disabled.
    const sendButton = screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement;
    await vi.waitFor(() => expect(sendButton.disabled).toBe(false));
    type('Amount (₪)', '11');
    // Retry would resend the old body: gone while the form differs (audit 3).
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    click('Send');
    expect(await screen.findByText('Transfer done')).toBeTruthy();
    expect(key(calls[3])).not.toBe(key(calls[1]));
    expect(body(calls[3]).amountAgorot).toBe(1100);
  });

  it('no answer at all, then Send with the same form: the same key, so no double transfer', async () => {
    await open([]);
    const lost: Call[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      lost.push({ init });
      throw new TypeError('offline');
    });
    send();
    expect(await screen.findByText(OOPS)).toBeTruthy();
    const calls = fakeFetch([DONE]);
    click('Send');
    expect(await screen.findByText('Transfer done')).toBeTruthy();
    expect(key(calls[0])).toBe(key(lost[0]));
  });

  it('400: the banner, and the client text under each named field (D105)', async () => {
    const details = [
      { field: 'toEmail', message: 'Invalid email address' },
      { field: 'amountAgorot', message: 'Too small: expected number to be >=1' },
    ];
    await open([fail(400, 'VALIDATION_FAILED', { details })]);
    send('receiver@', '0');
    expect(await screen.findByText('Some fields are invalid.')).toBeTruthy();
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
    expect(screen.getByText('Enter an amount of at least ₪0.01.')).toBeTruthy();
  });

  it.each([
    ['INSUFFICIENT_FUNDS', 'The amount is more than your balance.'],
    ['RECEIVER_NOT_FOUND', 'No verified account has that email.'],
    ['SELF_TRANSFER', 'You cannot send money to yourself.'],
  ])('422 %s: under its field, no banner', async (code, text) => {
    await open([fail(422, code)]);
    send();
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('401 and a failed refresh: the session is over, so Login', async () => {
    // The last 401 answers the one retry after a failed refresh (WB-134).
    await open([fail(401, 'NOT_LOGGED_IN'), fail(401, 'INVALID_REFRESH'), fail(401, 'NOT_LOGGED_IN')]);
    send();
    expect(await screen.findByText('LOGIN')).toBeTruthy();
  });

  it('an amount that is no plain number: the field text, and no request', async () => {
    const calls = await open([]);
    send('receiver@example.com', '10.555');
    expect(await screen.findByText('Enter an amount of at least ₪0.01.')).toBeTruthy();
    expect(calls).toHaveLength(1); // only the guard's GET /account
  });

  it('an amount past the spec maximum (D65): the balance text, and no request', async () => {
    const calls = await open([]);
    send('receiver@example.com', '90071992547409.92'); // 2^53 agorot
    expect(await screen.findByText('The amount is more than your balance.')).toBeTruthy();
    expect(calls).toHaveLength(1);
  });

  it('loading: Send is disabled; "Back to dashboard" leaves', async () => {
    await open([]);
    vi.stubGlobal('fetch', () => new Promise(() => {})); // never answers
    send();
    expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Back to dashboard' }));
    expect(await screen.findByText('DASHBOARD')).toBeTruthy();
  });
});
