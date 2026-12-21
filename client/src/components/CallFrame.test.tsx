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
