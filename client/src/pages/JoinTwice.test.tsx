// The Join page with two links, two presses, and after a reload (D205, D209).
// Run once (D109):  npx vitest run --config vitest.pages.config.ts
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CALL, fail, jitsi, resetJitsi } from '../test-calls';
import { type Answer, fakeFetch } from '../test-utils';
import { JoinCall } from './JoinCall';

vi.mock('../api/jitsi', async (original) => ({
  ...(await original<object>()), ...(await import('../test-calls')).fakeJitsi,
}));

beforeEach(resetJitsi);
afterEach(cleanup);

const ENDED: Answer = { status: 204 };
const GONE = fail(404, 'INVITE_NOT_FOUND');
const CLOSE = 'Close the call for both';
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const codes = (calls: { init: RequestInit }[]) => calls.map((c) => JSON.parse(String(c.init.body)).code);

function open(answers: Answer[]) {
  window.history.replaceState(null, '', '/call#one');
  const calls = fakeFetch(answers);
  render(
    <BrowserRouter>
      <Routes>
        <Route path="/call" element={<JoinCall />} />
      </Routes>
    </BrowserRouter>,
  );
  return calls;
}
/** Another mailed link opens in the same tab: no page load. */
const openLink = (hash: string) =>
  act(() => {
    window.history.pushState(null, '', `/call${hash}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
const inCall = (n: number) => vi.waitFor(() => expect(jitsi.opened).toHaveLength(n));

describe('Join a support call, more than once', () => {
  it("a second customer's link: the hang-up closes the first call, then the second can be joined", async () => {
    const calls = open([CALL, fail(500, 'INTERNAL_ERROR'), ENDED, CALL]);
    press('Join');
    await inCall(1);
    openLink('#two');
    expect(jitsi.opened[0]?.disposed).toBe(false); // the talk goes on
    press(CLOSE);
    await screen.findByText(/The customer was not told/); // before the new link
    press('Retry');
    fireEvent.click(await screen.findByRole('button', { name: 'Join' }));
    await inCall(2);
    expect(codes(calls)).toEqual(['one', 'one', 'one', 'two']);
  });

  it('two presses of Join send one request; two hang-ups at once too', async () => {
    const calls = open([CALL, ENDED, fail(500, 'INTERNAL_ERROR')]);
    press('Join');
    expect((screen.getByRole('button', { name: 'Join' }) as HTMLButtonElement).disabled).toBe(true);
    press('Join');
    await inCall(1);
    act(() => {
      jitsi.opened[0]?.fire.readyToClose?.();
      press(CLOSE);
    });
    expect(await screen.findByText(/You closed the call/)).toBeTruthy();
    expect(calls).toHaveLength(2);
  });

  it('after a reload past the 60 minutes: no new join, but the call can be closed', async () => {
    const calls = open([GONE, ENDED]);
    press('Join');
    await screen.findByText('This link was already used or has ended.');
    press(CLOSE);
    expect(await screen.findByText(/You closed the call/)).toBeTruthy();
    expect(calls[1]?.url).toBe('/api/calls/invited/end');
  });

  it("closing another browser's call: no success is claimed", async () => {
    open([GONE, GONE]);
    press('Join');
    await screen.findByText('This link was already used or has ended.');
    press(CLOSE);
    expect(await screen.findByText('This browser has no open call to close.')).toBeTruthy();
    expect(screen.queryByText(/You closed the call/)).toBeNull();
  });
});
