// The Join page behind the mailed link (D205, D208, D209; docs/design.md,
// section 1). Run once (D109):  npx vitest run --config vitest.pages.config.ts
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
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
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

function open(link: string, answers: Answer[]) {
  const calls = fakeFetch(answers);
  render(
    <MemoryRouter initialEntries={[link]}>
      <Routes>
        <Route path="/call" element={<JoinCall />} />
      </Routes>
    </MemoryRouter>,
  );
  return calls;
}
async function joined(answers: Answer[]) {
  const calls = open('/call#example-code', [CALL, ...answers]);
  press('Join');
  await vi.waitFor(() => expect(jitsi.opened).toHaveLength(1));
  return calls;
}
const hangUp = () => act(() => jitsi.opened[0]?.fire.readyToClose?.());
const body = (call?: { init: RequestInit }) => JSON.parse(String(call?.init.body));

describe('Join a support call', () => {
  it('opening the link sends nothing; Join sends the code and opens the call', async () => {
    const calls = open('/call#example-code', [CALL]);
    expect(calls).toHaveLength(0); // a mail scanner must not use the code up
    press('Join');
    await vi.waitFor(() => expect(jitsi.opened).toHaveLength(1));
    expect(calls[0]?.url).toBe('/api/calls/invited');
    expect(body(calls[0])).toEqual({ code: 'example-code' });
    expect(jitsi.opened[0]?.options).toMatchObject({ roomName: 'app/room1', jwt: 'a.b.c' });
  });

  it('hang up: the video closes, then the server is told, once (D209)', async () => {
    const calls = await joined([ENDED]);
    hangUp();
    expect(await screen.findByText(/You closed the call/)).toBeTruthy();
    expect(jitsi.opened[0]?.disposed).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.url).toBe('/api/calls/invited/end');
    expect(body(calls[1])).toEqual({ code: 'example-code' });
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
  });

  it("the page's own button closes the call too, for a stuck call screen", async () => {
    const calls = await joined([ENDED]);
    press('Close the call for both');
    expect(await screen.findByText(/You closed the call/)).toBeTruthy();
    expect(jitsi.opened[0]?.disposed).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it('the hang-up does not reach the server: it says so, and Retry sends it again', async () => {
    const calls = await joined([fail(500, 'INTERNAL_ERROR'), ENDED]);
    hangUp();
    expect(await screen.findByText(/The customer was not told/)).toBeTruthy();
    press('Retry');
    expect(await screen.findByText(/You closed the call/)).toBeTruthy();
    expect(calls).toHaveLength(3);
  });

  it('a 404 to the hang-up: nothing is left to close, so it is closed', async () => {
    await joined([fail(404, 'INVITE_NOT_FOUND')]);
    hangUp();
    expect(await screen.findByText(/You closed the call/)).toBeTruthy();
  });

  it('leaving the page without hanging up tells the server nothing', async () => {
    const calls = await joined([ENDED]);
    cleanup();
    expect(jitsi.opened[0]?.disposed).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it('a used link, a link with no code, and a script that fails', async () => {
    open('/call#old', [fail(404, 'INVITE_NOT_FOUND')]);
    press('Join');
    expect(await screen.findByText('This link was already used or has ended.')).toBeTruthy();
    cleanup();
    open('/call', []);
    expect(screen.getByText(/This link is incomplete/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
    cleanup();
    jitsi.fails = true;
    const calls = open('/call#example-code', [CALL, CALL]);
    press('Join');
    expect(await screen.findByText('The call screen did not load.')).toBeTruthy();
    press('Join');
    await vi.waitFor(() => expect(calls).toHaveLength(2)); // a new token
  });

  it('no answer: Join says so, and a hang-up is never called done', async () => {
    const calls = await joined([ENDED]);
    const answers = globalThis.fetch;
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    hangUp();
    expect(await screen.findByText(/The customer was not told/)).toBeTruthy();
    vi.stubGlobal('fetch', answers);
    press('Retry');
    expect(await screen.findByText(/You closed the call/)).toBeTruthy();
    expect(calls).toHaveLength(2);
    cleanup();
    open('/call#example-code', []);
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    press('Join');
    expect(await screen.findByText('Something went wrong on our side.')).toBeTruthy();
  });
});
