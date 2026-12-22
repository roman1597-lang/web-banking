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

const wait = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
/** Runs `steps` in a second call, opened under fake timers. */
async function timed(steps: () => Promise<void>) {
  await inCall([CALL]);
  vi.useFakeTimers();
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Leave the call' }));
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    await wait(0); // the answer arrives
    await steps();
  } finally {
    vi.useRealTimers();
  }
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
    // Its topic stays, so the list is gone, and the focus is on the reason.
    expect(screen.queryByLabelText('What is it about?')).toBeNull();
    expect(document.activeElement?.textContent).toMatch(/You left the call/);
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    await vi.waitFor(() => expect(jitsi.opened).toHaveLength(2));
    expect(JSON.parse(String(calls[2]?.init.body))).toEqual({ topic: 'assistant' });
    act(() => jitsi.opened[1]?.fire.readyToClose?.());
    ended('c1');
    expect(await screen.findByText(/This session is closed/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Go back' })).toBeNull();
  });

  it('Leave the call: Jitsi hangs up before the screen goes (WB-233)', async () => {
    jitsi.silent = true;
    await inCall();
    const leave = screen.getByRole('button', { name: 'Leave the call' }) as HTMLButtonElement;
    fireEvent.click(leave);
    expect(jitsi.opened[0]?.commands).toEqual(['hangup']);
    expect(jitsi.opened[0]?.disposed).toBe(false);
    expect(leave.disabled).toBe(true); // one hang-up
    act(() => jitsi.opened[0]?.fire.readyToClose?.());
    expect(screen.getByText(/You left the call/)).toBeTruthy();
    expect(jitsi.opened[0]?.disposed).toBe(true);
  });

  it('nobody joins in time: said a minute after the limit (D210)', async () => {
    await timed(async () => {
      await wait(959);
      expect(jitsi.opened[1]?.disposed).toBe(false);
      await wait(1);
      expect(screen.getByText(/Nobody could answer/)).toBeTruthy();
      expect(jitsi.opened[1]?.disposed).toBe(true);
    });
  });

  it('the time passes after the customer left: the page does not claim that nobody came', async () => {
    await timed(async () => {
      act(() => jitsi.opened[1]?.fire.readyToClose?.());
      await wait(959);
      expect(screen.getByRole('button', { name: 'Go back' })).toBeTruthy();
      await wait(1);
      expect(screen.getByText(/may be over by now/)).toBeTruthy();
      expect(screen.queryByText(/Nobody could answer/)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Go back' })).toBeNull();
      expect(button().disabled).toBe(false); // a new call, the same topic
    });
  });

  it("support joins: no limit any more; the customer's own second tab is not support", async () => {
    await timed(async () => {
      act(() => jitsi.opened[1]?.fire.participantJoined?.({ displayName: 'Customer' }));
      expect(screen.getByText(/We told support/)).toBeTruthy();
      act(() => jitsi.opened[1]?.fire.participantJoined?.({ displayName: 'Support' }));
      expect(screen.queryByText(/We told support/)).toBeNull();
      await wait(5000);
      expect(jitsi.opened[1]?.disposed).toBe(false);
    });
  });
});
