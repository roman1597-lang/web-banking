// How a call with support ends (D209, D210; docs/design.md, section 1).
// Run once (D109):  npx vitest run --config vitest.pages.config.ts
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { Route } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireLogin } from '../auth/RequireLogin';
import { CALL, ended, jitsi, resetJitsi } from '../test-calls';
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
async function inCall(answers: Answer[] = []) {
  const calls = await open([CALL, ...answers]);
  pick('assistant');
  fireEvent.click(button());
  await vi.waitFor(() => expect(jitsi.opened).toHaveLength(1));
  return calls;
}

describe('The end of a call with support', () => {
  it('support hangs up: the screen closes, "session closed", and a new topic is asked (D209)', async () => {
    await inCall();
    ended('another-call'); // an older call's end changes nothing
    expect(jitsi.opened[0]?.disposed).toBe(false);
    ended('c1');
    expect(await screen.findByText(/This session is closed/)).toBeTruthy();
    expect(jitsi.opened[0]?.disposed).toBe(true);
    expect(button().disabled).toBe(true);
  });

  it('the push overtakes the answer of a return: still closed, no call screen', async () => {
    await open([CALL]);
    pick('transfer');
    fireEvent.click(button());
    ended('c1'); // before the 201 has been read
    expect(await screen.findByText(/This session is closed/)).toBeTruthy();
    expect(jitsi.opened).toHaveLength(0);
  });

  it('the customer hangs up: they can go back with the same topic, until support closes', async () => {
    const calls = await inCall([CALL]);
    act(() => jitsi.opened[0]?.fire.readyToClose?.());
    fireEvent.click(await screen.findByRole('button', { name: 'Go back' }));
    await vi.waitFor(() => expect(jitsi.opened).toHaveLength(2));
    expect(JSON.parse(String(calls[2]?.init.body))).toEqual({ topic: 'assistant' });
    act(() => jitsi.opened[1]?.fire.readyToClose?.());
    ended('c1');
    expect(await screen.findByText(/This session is closed/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Go back' })).toBeNull();
  });

  it('nobody joins in time: the call leaves the screen; once somebody has, it stays (D210)', async () => {
    await inCall([CALL]);
    vi.useFakeTimers();
    try {
      act(() => jitsi.opened[0]?.fire.readyToClose?.());
      fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
      await act(() => vi.advanceTimersByTimeAsync(0)); // the answer arrives
      await act(() => vi.advanceTimersByTimeAsync(899_000));
      expect(jitsi.opened[1]?.disposed).toBe(false);
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(screen.getByText(/Nobody could answer/)).toBeTruthy();
      expect(jitsi.opened[1]?.disposed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
    cleanup();
    jitsi.opened.length = 0;
    await inCall();
    vi.useFakeTimers();
    try {
      act(() => jitsi.opened[0]?.fire.participantJoined?.());
      await act(() => vi.advanceTimersByTimeAsync(2_000_000));
      expect(jitsi.opened[0]?.disposed).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
