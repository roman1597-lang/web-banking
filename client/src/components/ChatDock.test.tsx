// One chat panel above the pages: whose chat it shows, and what a page
// change, a logout or an account change does to it (D140, D142).
// Run once (D109):
//   npx vitest run --config vitest.pages.config.ts src/components/ChatDock.test.tsx
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Route } from 'react-router';
import { appRoutes } from '../App';
import { RequireLogin, useSession } from '../auth/RequireLogin';
import { renderAt } from '../test-utils';
import { ChatDock } from './ChatDock';

afterEach(cleanup);

type Reply = [status: number, body?: unknown] | Promise<[number, unknown]>;
const account = (email: string, demo = false): Reply => [
  200,
  { email, phone: '+972501234567', balanceAgorot: 0, transactions: [], demo },
];
const chatOf = (...texts: string[]): Reply => [
  200,
  { turns: texts.map((content, i) => ({ id: String(i), role: 'user', content, createdAt: '' })) },
];
const out: Reply = [401, { code: 'NOT_LOGGED_IN', message: 'x' }];

/** Answers by request ("POST /chat"), whatever the order; anything else is
 * a 500. `replies` can be changed during a test. */
function fakeApi(replies: Record<string, Reply>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const call = `${init.method ?? 'GET'} ${url.replace('/api', '')}`;
    calls.push(call);
    const [status, body] = await (replies[call] ?? [500]);
    return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status });
  });
  return { calls, replies };
}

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
    await click('Send');
    expect(await screen.findByText(text)).toBeTruthy();
  });
});
