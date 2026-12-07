// The assistant's transfer card in the chat panel (phase 9; D173, D177).
// Run once (D109):
//   npx vitest run --config vitest.pages.config.ts src/components/ChatConfirm.test.tsx
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Answer, fakeFetch } from '../test-utils';
import { ChatPanel } from './ChatPanel';

afterEach(cleanup);

const card = { confirmationId: 'c1', toEmail: 'ben@example.com', amountAgorot: 1050, expiresAt: '2100-01-01T12:05:00.000Z' };
const proposed: Answer = {
  status: 200,
  body: { id: '9', kind: 'confirm', answer: 'Send ₪10.50 to ben@example.com? Confirm or cancel within 5 minutes.', votable: false, confirmation: card },
};
const empty: Answer = { status: 200, body: { turns: [] } };
const turn = (id: string, role: string, content: string, extra = {}) =>
  ({ id, role, content, createdAt: '2100-01-01T12:00:00.000Z', ...extra });
const onSent = vi.fn();
beforeEach(() => onSent.mockClear());

/** Opens the panel, sends a message whose answer is `proposed`. */
async function carded(after: Answer[]) {
  const calls = fakeFetch([empty, proposed, ...after]);
  render(<ChatPanel asker="account" onTransferSent={onSent} />);
  fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
  fireEvent.change(await screen.findByLabelText('Your message'), { target: { value: 'Send Ben ₪10.50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await screen.findByRole('group', { name: 'Confirm the transfer' });
  return calls;
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('the transfer card', () => {
  it('Confirm sends only the id and yes; the outcome shows; the pages reload', async () => {
    const sent: Answer = { status: 200, body: { id: '11', kind: 'answered', answer: 'Done.', votable: false, transfer: { status: 'sent' } } };
    const calls = await carded([sent]);
    expect(screen.getByText('₪10.50 to ben@example.com')).toBeTruthy();
    screen.getByRole('button', { name: 'Confirm transfer' }).focus(); // a keyboard user
    press('Confirm transfer');
    expect(await screen.findByText('Transfer sent')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Your message')); // not lost to the page
    expect(calls[2]?.url).toBe('/api/chat/confirmations');
    expect(JSON.parse(String(calls[2]?.init.body))).toEqual({ confirmationId: 'c1', confirm: true });
    expect(screen.getByText('Yes, send it.')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Confirm the transfer' })).toBeNull();
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it.each([
    [409, 'THREAD_BUSY', 'Your last message is still being answered. Try again in a moment.'],
    [429, 'TOO_MANY_MESSAGES', 'Too many messages were sent. Try again later.'],
  ])('a %i keeps the card, to answer again, and says why', async (status, code, words) => {
    await carded([{ status, body: { code, message: 'x' } }]);
    press('Confirm transfer');
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Confirm the transfer' })).toBeTruthy();
    expect(onSent).not.toHaveBeenCalled();
  });

  it("a no that a dead run's earlier yes had paid says why it reads sent", async () => {
    const paid: Answer = { status: 200, body: { id: '13', kind: 'answered', answer: 'ok', votable: false, transfer: { status: 'sent' } } };
    await carded([paid]);
    press('Cancel transfer');
    expect(await screen.findByText('Transfer sent: your earlier yes had already paid, so it could not be cancelled')).toBeTruthy();
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it('a 503 keeps the card; a 404 takes it away and shows the saved chat', async () => {
    const down: Answer = { status: 503, body: { code: 'CHAT_UNAVAILABLE', message: 'Chat is unavailable right now.' } };
    const gone: Answer = { status: 404, body: { code: 'CONFIRMATION_NOT_FOUND', message: 'This transfer is no longer waiting for an answer.' } };
    // The first yes paid, but its answer was lost: the saved chat tells it.
    const saved = { turns: [turn('1', 'user', 'Yes, send it.'), turn('2', 'assistant', 'Done.', { kind: 'answered', transfer: { status: 'sent' } })] };
    await carded([down, gone, { status: 200, body: saved }]);
    press('Confirm transfer');
    expect(await screen.findByText(/Chat is unavailable/)).toBeTruthy();
    press('Confirm transfer');
    expect(await screen.findByText(/no longer waiting/)).toBeTruthy();
    expect(await screen.findByText('Transfer sent')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Confirm the transfer' })).toBeNull();
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it('a message settles the card: a 503 keeps it; a 200 tells its outcome', async () => {
    const down: Answer = { status: 503, body: { code: 'CHAT_UNAVAILABLE', message: 'x' } };
    const paid = { id: '12', kind: 'answered', answer: 'Your earlier transfer went through.', votable: false };
    await carded([down, { status: 200, body: { ...paid, transfer: { status: 'sent' } } }]);
    const ask = () => {
      fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Did it go?' } });
      press('Send');
    };
    ask();
    await screen.findByText(/Chat is unavailable/);
    expect(screen.getByRole('group', { name: 'Confirm the transfer' })).toBeTruthy(); // it still waits
    ask();
    await screen.findByText('Transfer sent');
    expect(screen.queryByRole('group', { name: 'Confirm the transfer' })).toBeNull();
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it("a no's answer may bring a new card; its buttons wait while a message is out", async () => {
    const card2 = { ...card, confirmationId: 'c2', amountAgorot: 500 };
    const cancelled = { status: 'cancelled' };
    const no: Answer = { status: 200, body: { id: '11', kind: 'confirm', answer: 'Send ₪5?', votable: false, transfer: cancelled, confirmation: card2 } };
    const hi: Answer = { status: 200, body: { id: '12', kind: 'answered', answer: 'Hi.', votable: false } };
    await carded([no, hi]);
    press('Cancel transfer');
    expect(await screen.findByText('₪5.00 to ben@example.com')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hi' } });
    press('Send');
    expect(screen.getByRole('button', { name: 'Confirm transfer' }).hasAttribute('disabled')).toBe(true);
    expect(await screen.findByText('Hi.')).toBeTruthy();
  });

  it("a reload: a no's answer that reads sent still says why; an unknown code is left out", async () => {
    const odd = { status: 'refused', code: 'SOMETHING_NEW' };
    const turns = [turn('1', 'user', 'No, cancel it.'), turn('2', 'assistant', 'Done.', { kind: 'answered', transfer: { status: 'sent' } }),
      turn('3', 'user', 'Yes, send it.'), turn('4', 'assistant', 'No.', { kind: 'answered', transfer: odd })];
    fakeFetch([{ status: 200, body: { turns } }]);
    render(<ChatPanel asker="account" />);
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
    expect(await screen.findByText('Transfer sent: your earlier yes had already paid, so it could not be cancelled')).toBeTruthy();
    expect(screen.getByText('Transfer refused by the bank. Nothing was sent.')).toBeTruthy();
  });

  it('a reload shows the outcome under its answer, and no card', async () => {
    const refused = { status: 'refused', code: 'INSUFFICIENT_FUNDS' };
    fakeFetch([{ status: 200, body: { turns: [turn('1', 'user', 'Yes, send it.'), turn('2', 'assistant', 'No.', { kind: 'answered', transfer: refused })] } }]);
    render(<ChatPanel asker="account" />);
    fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
    // The bank's code in words, never the code itself.
    expect(await screen.findByText('Transfer refused by the bank. The amount is more than your balance. Nothing was sent.')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Confirm the transfer' })).toBeNull();
  });
});
