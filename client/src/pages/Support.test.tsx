// Talk to support (D207-D210; docs/design.md, section 1). Jitsi's script
// and the notices socket are fakes. Run once (D109):
//   npx vitest run --config vitest.pages.config.ts
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { Route } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireLogin } from '../auth/RequireLogin';
import { type Answer, fakeFetch, renderAt } from '../test-utils';
import { Support } from './Support';

// `vi.hoisted` = made before the mocks below, which use it.
const jitsi = vi.hoisted(() => ({
  opened: [] as { domain: string; options: Record<string, unknown>; disposed: boolean; hangUp: () => void }[],
  fails: false,
}));
vi.mock('../api/jitsi', () => ({
  loadJitsi: async () => {
    if (jitsi.fails) throw new Error('no script');
    return class {
      call: (typeof jitsi.opened)[number];
      constructor(domain: string, options: Record<string, unknown>) {
        this.call = { domain, options, disposed: false, hangUp: () => {} };
        jitsi.opened.push(this.call);
      }
      addListener(event: string, fn: () => void) {
        if (event === 'readyToClose') this.call.hangUp = fn;
      }
      dispose() {
        this.call.disposed = true;
      }
    };
  },
}));
const socket = vi.hoisted(() => ({ ended: new Set<(callId: string) => void>() }));
vi.mock('../auth/Notices', () => ({
  useNotices: () => ({
    online() {}, offline() {}, reload() {}, onReload: () => () => {},
    onCallEnded(fn: (callId: string) => void) {
      socket.ended.add(fn);
      return () => socket.ended.delete(fn);
    },
  }),
}));

beforeEach(() => {
  jitsi.opened.length = 0;
  jitsi.fails = false;
});
afterEach(cleanup);

const ACCOUNT: Answer = {
  status: 200,
  body: { email: 'dana@example.com', phone: '+972501234567', balanceAgorot: 0, transactions: [], demo: true },
};
const CALL: Answer = { status: 201, body: { callId: 'c1', appId: 'app', room: 'room1', token: 'a.b.c' } };
const fail = (status: number, code: string, headers?: Record<string, string>): Answer => ({
  status, headers, body: { code, message: 'server text, never shown' },
});
const button = () => screen.getByRole('button', { name: 'Talk to support' }) as HTMLButtonElement;
const pick = (value: string) =>
  fireEvent.change(screen.getByLabelText('What is it about?'), { target: { value } });
const ended = (callId: string) => act(() => socket.ended.forEach((fn) => fn(callId)));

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

describe('Talk to support', () => {
  it('the button is off until a topic is picked; then the topic is sent and the call opens', async () => {
    const calls = await open([CALL]);
    expect(button().disabled).toBe(true);
    pick('assistant');
    expect(button().disabled).toBe(false);
    fireEvent.click(button());
    expect(await screen.findByText(/We told support/)).toBeTruthy();
    expect(calls[1]?.url).toBe('/api/calls');
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({ topic: 'assistant' });
    await vi.waitFor(() => expect(jitsi.opened).toHaveLength(1));
    expect(jitsi.opened[0]?.domain).toBe('8x8.vc');
    expect(jitsi.opened[0]?.options).toMatchObject({ roomName: 'app/room1', jwt: 'a.b.c' });
  });

  it('support hangs up: the screen closes, "session closed", and a new topic is asked (D209)', async () => {
    await inCall();
    ended('another-call'); // an older call's end changes nothing
    expect(jitsi.opened[0]?.disposed).toBe(false);
    ended('c1');
    expect(await screen.findByText(/This session is closed/)).toBeTruthy();
    expect(jitsi.opened[0]?.disposed).toBe(true);
    expect(button().disabled).toBe(true);
  });

  it('the customer hangs up: they can go back with the same topic, until support closes', async () => {
    const calls = await inCall([CALL]);
    act(() => jitsi.opened[0]?.hangUp());
    fireEvent.click(await screen.findByRole('button', { name: 'Go back' }));
    await vi.waitFor(() => expect(jitsi.opened).toHaveLength(2));
    expect(JSON.parse(String(calls[2]?.init.body))).toEqual({ topic: 'assistant' });
    act(() => jitsi.opened[1]?.hangUp());
    ended('c1');
    expect(await screen.findByText(/This session is closed/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Go back' })).toBeNull();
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
  });

  it('the session ended: Login', async () => {
    await open([fail(401, 'NOT_LOGGED_IN'), fail(401, 'INVALID_REFRESH'), fail(401, 'NOT_LOGGED_IN')]);
    pick('transfer');
    fireEvent.click(button());
    expect(await screen.findByText('LOGIN')).toBeTruthy();
  });
});
