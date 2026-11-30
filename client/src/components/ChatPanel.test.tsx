// The chat panel on its own: its states, and which route it calls (D103,
// D140, D142). Run once (D109):
//   npx vitest run --config vitest.pages.config.ts src/components/ChatPanel.test.tsx
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Asker } from '../api/chat';
import { type Answer, fakeFetch } from '../test-utils';
import { ChatPanel } from './ChatPanel';

afterEach(cleanup);

const turn = (id: string, role: string, content: string, kind?: string) => ({
  id, role, content, createdAt: '2100-01-01T12:00:00.000Z', ...(kind && { kind }),
});
const saved = (...turns: object[]): Answer => ({ status: 200, body: { turns } });
const answer: Answer = { status: 200, body: { id: '9', kind: 'answered', answer: 'It is.' } };
const onSessionEnded = vi.fn();

/** Opens the panel beside a password field; `answers` = fetch's, in order. */
function open(asker: Asker, answers: Answer[]) {
  const calls = fakeFetch(answers);
  const view = render(
    <>
      <input aria-label="Password" />
      <ChatPanel asker={asker} onSessionEnded={onSessionEnded} />
    </>,
  );
  expect(calls).toHaveLength(0); // closed, it loads nothing
  fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
  return { calls, view };
}

const box = () => screen.findByLabelText('Your message') as Promise<HTMLTextAreaElement>;
const type = async (value: string) => fireEvent.change(await box(), { target: { value } });
const button = (name: string) => screen.getByRole('button', { name });

describe('ChatPanel', () => {
  it.each([
    ['account', '/api/chat', /for 7 days/],
    ['demo', '/api/chat', /until your demo ends/],
    ['visitor', '/api/chat/visitor', /for 24 hours/],
  ] as const)('%s: its own route, for the chat and for a message', async (asker, url, kept) => {
    const { calls } = open(asker, [saved(), answer]);
    expect(screen.getByRole('progressbar')).toBeTruthy(); // loading
    expect(await screen.findByText(/No messages yet/)).toBeTruthy();
    expect(screen.getByText(kept)).toBeTruthy();
    await type('  Is it?  ');
    fireEvent.click(button('Send'));
    expect(screen.getByText('Is it?')).toBeTruthy(); // shown at once
    expect(screen.getByText(/The bot is answering/)).toBeTruthy();
    expect(await screen.findByText('It is.')).toBeTruthy();
    expect(screen.queryByText(/The bot is answering/)).toBeNull();
    expect((await box()).value).toBe('');
    expect(calls.map((c) => [c.init.method ?? 'GET', c.url])).toEqual([['GET', url], ['POST', url]]);
    expect(JSON.parse(String(calls[1]!.init.body))).toEqual({ message: 'Is it?' });
  });

  it('a load never moves focus: typing a password stays in its field', async () => {
    open('visitor', [saved()]);
    const password = screen.getByLabelText('Password');
    password.focus();
    await box();
    expect(document.activeElement).toBe(password);
  });

  it('text, never HTML; who wrote it; its kind; a new answer comes after', async () => {
    const html = '<img src=x onerror=alert(1)>';
    const late: Answer = { status: 200, body: { id: '9', kind: 'off_topic', answer: 'No.' } };
    open('visitor', [saved(turn('1', 'user', 'Hi'), turn('2', 'assistant', html, 'unknown')), late]);
    expect(await screen.findByText(html)).toBeTruthy(); // the tag, as text
    expect(document.querySelector('img')).toBeNull();
    await type('Hey');
    fireEvent.click(button('Send'));
    await screen.findByText('No.');
    const parts = ['You', 'Hi', 'Bot', html, "Not covered by the bank's rules", 'You', 'Hey', 'Bot', 'No.', 'Not about banking'];
    expect(screen.getByRole('log').textContent).toBe(parts.join(''));
  });

  it('Enter sends once; not blank, Shift+Enter or an input method', async () => {
    const { calls } = open('visitor', [saved(), answer]);
    const input = await box();
    await type('   ');
    fireEvent.keyDown(input, { key: 'Enter' });
    await type('Is it?');
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    // Enter that only accepts a word; 229 = how some browsers mark it.
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
    expect(calls).toHaveLength(1);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.readOnly).toBe(true); // busy
    // No `await` here: it would let the answer arrive first. A real box
    // refuses the text; the code must refuse the message too.
    fireEvent.change(input, { target: { value: 'Again' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText('It is.')).toBeTruthy();
    expect(calls).toHaveLength(2);
  });

  it('Send keeps the focus while busy; too long is refused, and says so', async () => {
    const { calls } = open('visitor', [saved(), answer]);
    await type('😀'.repeat(1001));
    expect(screen.getByText('Use up to 1,000 characters.')).toBeTruthy();
    button('Send').focus();
    fireEvent.click(button('Send'));
    expect(calls).toHaveLength(1);
    await type('😀'.repeat(1000));
    fireEvent.click(button('Send'));
    expect(button('Send').hasAttribute('disabled')).toBe(false);
    expect(await screen.findByText('It is.')).toBeTruthy();
    expect(document.activeElement).toBe(button('Send'));
  });

  it('the session ended: says so once, but not after the panel is gone', async () => {
    const out: Answer = { status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } };
    // Each message: 401, the refresh, then its one retry, all refused.
    const { calls, view } = open('account', [saved(), out, out, out, out, out, out]);
    await type('Is it?');
    fireEvent.click(button('Send'));
    await waitFor(() => expect(onSessionEnded).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button('Send').getAttribute('aria-disabled')).toBe('false'));
    fireEvent.click(button('Send'));
    view.unmount();
    await waitFor(() => expect(calls).toHaveLength(7));
    await new Promise((done) => setTimeout(done, 20)); // let its error land
    expect(onSessionEnded).toHaveBeenCalledTimes(1);
  });
});
