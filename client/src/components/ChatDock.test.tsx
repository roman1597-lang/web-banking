// One chat panel above the pages: whose chat it shows, and what a page
// change, a logout or an account change does to it (D140, D142).
// Run once (D109):
//   npx vitest run --config vitest.pages.config.ts src/components/ChatDock.test.tsx
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Route } from 'react-router';
import { appRoutes } from '../App';
import { RequireLogin, useSession } from '../auth/RequireLogin';
import { account, chatOf, fakeApi, out, renderAt } from '../test-utils';
import { ChatDock } from './ChatDock';

afterEach(cleanup);

// Spies, so a test can see the notices socket closed and the pages reloaded.
const notices = vi.hoisted(() => ({ online() {}, offline: vi.fn(), onReload: () => () => {}, reload: vi.fn() }));
vi.mock('../auth/Notices', () => ({ useNotices: () => notices, NoticesProvider: () => null }));

const click = async (name: string) =>
  fireEvent.click(await screen.findByRole('button', { name }));
const box = () => screen.findByLabelText('Your message') as Promise<HTMLTextAreaElement>;
const type = async (value: string) => fireEvent.change(await box(), { target: { value } });

describe('ChatDock', () => {
  it.each(['/login', '/signup'])('%s: the visitor chat', async (url) => {
    const { calls } = fakeApi({ 'GET /chat/visitor': chatOf() });
    renderAt(url, appRoutes);
    await click('Chat');
    expect(await screen.findByText(/for 24 hours/)).toBeTruthy();
    await box();
    expect(calls).toEqual(['GET /chat/visitor']);
  });

  it('Login to Sign up: the same chat and draft stay', async () => {
    const { calls } = fakeApi({ 'GET /chat/visitor': chatOf() });
    renderAt('/login', appRoutes);
    await click('Chat');
    await type('A draft');
    fireEvent.click(screen.getByRole('link', { name: /Create an account/ }));
    expect(await screen.findByText('Step 1 of 2')).toBeTruthy();
    expect((await box()).value).toBe('A draft');
    expect(calls).toHaveLength(1);
  });

  it('a page change while the bot answers: the answer still arrives', async () => {
    let finish: (reply: [number, unknown]) => void = () => {};
    const { calls } = fakeApi({
      'GET /account': account('a@example.com'),
      'GET /chat': chatOf(),
      'POST /chat': new Promise((done) => { finish = done; }),
    });
    renderAt('/dashboard', appRoutes);
    await click('Chat');
    await type('Is it?');
    await click('Send');
    fireEvent.click(screen.getByRole('link', { name: 'Send money' }));
    expect(await screen.findByLabelText('To (email)')).toBeTruthy();
    finish([200, { id: '9', kind: 'answered', answer: 'It is.' }]);
    expect(await screen.findByText('It is.')).toBeTruthy();
    expect(calls.filter((call) => call.includes('/chat'))).toEqual(['GET /chat', 'POST /chat']);
  });

  it("the assistant's transfer went through: the pages reload their numbers", async () => {
    const sent = { id: '9', kind: 'answered', answer: 'It went.', votable: false, transfer: { status: 'sent' } };
    fakeApi({ 'GET /account': account('a@example.com'), 'GET /chat': chatOf(), 'POST /chat': [200, sent] });
    renderAt('/dashboard', appRoutes);
    await click('Chat');
    await type('Did it go?');
    await click('Send');
    expect(await screen.findByText('Transfer sent')).toBeTruthy();
    expect(notices.reload).toHaveBeenCalledTimes(1);
  });

  it('after Log out, a visitor sees a new, closed panel', async () => {
    const { calls } = fakeApi({
      'GET /account': account('a@example.com'),
      'GET /chat': chatOf('From account a'),
      'GET /chat/visitor': chatOf(),
      'POST /auth/logout': [204],
    });
    renderAt('/dashboard', appRoutes);
    await click('Chat');
    await type('A draft');
    await click('Log out');
    expect(await screen.findByText('You are logged out.')).toBeTruthy();
    expect(screen.queryByText('From account a')).toBeNull();
    await click('Chat'); // it had closed
    expect((await box()).value).toBe('');
    expect(calls.at(-1)).toBe('GET /chat/visitor');
  });

  it('the session ends at a card: Login; the same account back sees no card (D177)', async () => {
    const card = { confirmationId: 'c1', toEmail: 'ben@example.com', amountAgorot: 1050, expiresAt: '2100-01-01T12:05:00.000Z' };
    const proposed = { id: '9', kind: 'confirm', answer: 'Send?', votable: false, confirmation: card };
    const { replies } = fakeApi({ 'GET /account': account('a@example.com'), 'GET /chat': chatOf(), 'POST /chat': [200, proposed] });
    renderAt('/dashboard', appRoutes);
    await click('Chat');
    await type('Send Ben ₪10.50');
    await click('Send');
    await screen.findByRole('group', { name: 'Confirm the transfer' });
    replies['POST /chat/confirmations'] = out; // its refresh fails too: a 500
    await click('Confirm transfer');
    expect(await screen.findByText('Log in again.')).toBeTruthy();
    replies['POST /auth/login'] = [204];
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a-good-password' } });
    await click('Log in');
    await screen.findByText('Recent transactions'); // the dashboard, not Login's chat
    await click('Chat');
    await box();
    expect(screen.queryByRole('group', { name: 'Confirm the transfer' })).toBeNull();
  });

  it('a reload that finds another account starts a new panel', async () => {
    const Reload = () => <button onClick={useSession().reload}>Reload</button>;
    const { replies } = fakeApi({
      'GET /account': account('a@example.com'),
      'GET /chat': chatOf('From account a'),
    });
    renderAt('/', (
      <Route element={<ChatDock />}>
        <Route path="/" element={<RequireLogin><Reload /></RequireLogin>} />
      </Route>
    ));
    await click('Chat');
    expect(await screen.findByText('From account a')).toBeTruthy();
    replies['GET /account'] = account('b@example.com');
    await click('Reload');
    await waitFor(() => expect(screen.queryByText('From account a')).toBeNull());
  });

  it.each([
    [false, 'Log in again.'],
    [true, /Your demo ended/],
  ])('the session ended (demo: %s): to Login, which says so', async (demo, text) => {
    fakeApi({
      'GET /account': account('a@example.com', demo),
      'GET /chat': chatOf(),
      'POST /chat': out,
      'POST /auth/refresh': out,
    });
    renderAt('/dashboard', appRoutes);
    await click('Chat');
    await type('Is it?');
    notices.offline.mockClear();
    await click('Send');
    expect(await screen.findByText(text)).toBeTruthy();
    expect(notices.offline).toHaveBeenCalled(); // D131: no session, no socket
  });
});
