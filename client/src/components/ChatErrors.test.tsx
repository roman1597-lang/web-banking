// The chat panel's errors, and what closing it keeps (D103, D141, D143).
// Run once (D109):
//   npx vitest run --config vitest.pages.config.ts src/components/ChatErrors.test.tsx
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Answer, fakeFetch } from '../test-utils';
import { ChatPanel } from './ChatPanel';

afterEach(cleanup);

const empty: Answer = { status: 200, body: { turns: [] } };
const answer: Answer = { status: 200, body: { id: '9', kind: 'answered', answer: 'It is.' } };
const box = () => screen.findByLabelText('Your message') as Promise<HTMLTextAreaElement>;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

/** Opens a visitor's panel; `answers` = what fetch returns, in order. */
function open(answers: Answer[]) {
  const calls = fakeFetch(answers);
  // Strict Mode, as in main.tsx: it runs each effect, its cleanup, then the
  // effect again, which must not make the panel ignore its errors.
  render(<StrictMode><ChatPanel asker="visitor" /></StrictMode>);
  click('Chat');
  return calls;
}

describe('ChatPanel errors', () => {
  it.each([
    [503, 'CHAT_UNAVAILABLE', /Chat is unavailable/],
    [429, 'TOO_MANY_MESSAGES', /try again in 2 minutes/],
  ])('a failed message (%s) goes back in the box; a new try clears the error', async (status, code, text) => {
    const headers = { 'Retry-After': '61' };
    open([empty, { status, body: { code, message: 'x' }, headers }, answer]);
    fireEvent.change(await box(), { target: { value: 'Is it?' } });
    click('Send');
    expect(await screen.findByText(text)).toBeTruthy();
    expect((await box()).value).toBe('Is it?');
    expect(screen.getByText(/No messages yet/)).toBeTruthy(); // nothing saved
    click('Send');
    expect(await screen.findByText('It is.')).toBeTruthy();
    expect(screen.queryByText(text)).toBeNull();
  });

  it('a lost connection shows the general error', async () => {
    open([empty]);
    fireEvent.change(await box(), { target: { value: 'Is it?' } });
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    click('Send');
    expect(await screen.findByText(/Something went wrong/)).toBeTruthy();
    expect((await box()).value).toBe('Is it?');
  });

  it('a failed load: Retry loads the chat and leaves focus on Close chat', async () => {
    open([{ status: 500 }, empty]);
    (await screen.findByRole('button', { name: 'Retry' })).focus();
    click('Retry');
    expect(await screen.findByText(/No messages yet/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close chat' }));
  });

  it('a failed load is tried again when the panel reopens', async () => {
    open([{ status: 500 }, empty]);
    await screen.findByText(/Something went wrong/);
    click('Close chat');
    click('Chat');
    expect(screen.queryByText(/Something went wrong/)).toBeNull();
    expect(await screen.findByText(/No messages yet/)).toBeTruthy();
  });

  it('closing keeps the chat and the draft, and loads nothing again', async () => {
    const calls = open([empty]);
    fireEvent.change(await box(), { target: { value: 'A draft' } });
    click('Close chat');
    expect(screen.queryByLabelText('Your message')).toBeNull();
    click('Chat');
    expect((await box()).value).toBe('A draft');
    expect(calls).toHaveLength(1);
  });
});
