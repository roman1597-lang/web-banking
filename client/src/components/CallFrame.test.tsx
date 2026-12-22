// CallFrame: one call screen, however React mounts it. Run once (D109):
//   npx vitest run --config vitest.pages.config.ts
import { cleanup, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Call } from '../api/calls';
import { jitsi, resetJitsi } from '../test-calls';
import { CallFrame } from './CallFrame';

vi.mock('../api/jitsi', async (original) => ({
  ...(await original<object>()), ...(await import('../test-calls')).fakeJitsi,
}));
afterEach(() => {
  cleanup();
  resetJitsi();
});

const call: Call = { callId: 'c1', appId: 'app', room: 'room1', token: 'a.b.c' };
const frame = <CallFrame call={call} onHangUp={() => {}} onFail={() => {}} />;
// The script's promise, and React after it, have settled.
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

it('StrictMode runs the effect twice: one call opens, on our settings', async () => {
  render(<StrictMode>{frame}</StrictMode>);
  await settled();
  expect(jitsi.opened).toHaveLength(1);
  expect(jitsi.opened[0]?.options.configOverwrite).toMatchObject({
    prejoinConfig: { enabled: false },
    hideConferenceSubject: true, // or the room's name is the title
    deeplinking: { disabled: true },
  });
});

it('gone before the script loads: no call opens', async () => {
  render(frame).unmount();
  await settled();
  expect(jitsi.opened).toHaveLength(0);
});

// WB-233: a removed iframe says no goodbye, so 8x8 kept showing the old
// tile, and a customer who came back was there twice.
const leavable = (leaving: boolean, onHangUp: () => void) => (
  <CallFrame call={call} leaving={leaving} onHangUp={onHangUp} onFail={() => {}} />
);

it('leaving: Jitsi hangs up first, and the screen stays until it is done', async () => {
  jitsi.silent = true;
  const onHangUp = vi.fn();
  const { rerender } = render(leavable(false, onHangUp));
  await settled();
  expect(jitsi.opened[0]?.commands).toEqual([]);
  rerender(leavable(true, onHangUp));
  expect(jitsi.opened[0]?.commands).toEqual(['hangup']);
  expect(jitsi.opened[0]?.disposed).toBe(false);
  expect(onHangUp).not.toHaveBeenCalled();
  jitsi.opened[0]?.fire.readyToClose?.();
  expect(onHangUp).toHaveBeenCalledTimes(1);
});

it('leaving a stuck call screen: gone after 3 seconds, not before', async () => {
  jitsi.silent = true;
  const onHangUp = vi.fn();
  const { rerender } = render(leavable(false, onHangUp));
  await settled();
  vi.useFakeTimers();
  try {
    rerender(leavable(true, onHangUp));
    vi.advanceTimersByTime(2999);
    expect(onHangUp).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onHangUp).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

it('leaving before the script has loaded: nothing to hang up, gone at once', () => {
  const onHangUp = vi.fn();
  render(leavable(true, onHangUp));
  expect(onHangUp).toHaveBeenCalledTimes(1);
  expect(jitsi.opened).toHaveLength(0);
});
