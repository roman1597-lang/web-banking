// Talk to support (D207-D210; docs/design.md, section 1).
// Run once (D109):  npx vitest run --config vitest.pages.config.ts
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { Route } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireLogin } from '../auth/RequireLogin';
import { CALL, fail, jitsi, resetJitsi } from '../test-calls';
import { type Answer, fakeFetch, renderAt } from '../test-utils';
import { Support } from './Support';

vi.mock('../api/jitsi', async (original) => ({
  ...(await original<object>()), ...(await import('../test-calls')).fakeJitsi,
}));
vi.mock('../auth/Notices', async () => (await import('../test-calls')).fakeNotices);

beforeEach(resetJitsi);
afterEach(cleanup);

const ACCOUNT: Answer = {
  status: 200,
  body: { email: 'dana@example.com', phone: '+972501234567', balanceAgorot: 0, transactions: [], demo: true },
};
const button = () => screen.getByRole('button', { name: 'Talk to support' }) as HTMLButtonElement;
const pick = (value: string) =>
  fireEvent.change(screen.getByLabelText('What is it about?'), { target: { value } });

async function open(answers: Answer[]) {
  const calls = fakeFetch([ACCOUNT, ...answers]); // the guard asks first
  renderAt('/support', (
    <>
      <Route path="/support" element={<RequireLogin><Support /></RequireLogin>} />
      <Route path="/login" element={<p>LOGIN</p>} />
    </>
  ));
  await screen.findByLabelText('What is it about?');
  return calls;
}

describe('Talk to support', () => {
  it('the button is off until a topic is picked; then the topic is sent and the call opens', async () => {
    const calls = await open([CALL]);
    expect(button().disabled).toBe(true);
    pick('assistant');
    expect(button().disabled).toBe(false);
    fireEvent.click(button());
    expect(await screen.findByText(/We told support/)).toBeTruthy();
    expect(document.activeElement?.tagName).toBe('H1');
    expect(calls[1]?.url).toBe('/api/calls');
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({ topic: 'assistant' });
    await vi.waitFor(() => expect(jitsi.opened).toHaveLength(1));
    expect(jitsi.opened[0]?.domain).toBe('8x8.vc');
    expect(jitsi.opened[0]?.options).toMatchObject({ roomName: 'app/room1', jwt: 'a.b.c' });
  });

  it("the call screen's script fails: a banner, and Retry asks for a new token", async () => {
    jitsi.fails = true;
    const calls = await open([CALL, CALL]);
    pick('other');
    fireEvent.click(button());
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await vi.waitFor(() => expect(calls).toHaveLength(3));
  });

  it('503 and 429: their own texts, and the topic stays picked', async () => {
    await open([
      fail(503, 'SUPPORT_UNREACHABLE'),
      fail(429, 'TOO_MANY_CALLS', { 'Retry-After': String(9 * 24 * 60 * 60) }),
    ]);
    pick('account');
    fireEvent.click(button());
    expect(await screen.findByText("Support can't be reached right now. Try again later.")).toBeTruthy();
    fireEvent.click(button());
    expect(await screen.findByText('You can try again in 9 days.')).toBeTruthy();
    expect(screen.queryByText(/can't be reached/)).toBeNull(); // the old one went
  });

  it('the session ended: Login', async () => {
    await open([fail(401, 'NOT_LOGGED_IN'), fail(401, 'INVALID_REFRESH'), fail(401, 'NOT_LOGGED_IN')]);
    pick('transfer');
    fireEvent.click(button());
    expect(await screen.findByText('LOGIN')).toBeTruthy();
  });
});
