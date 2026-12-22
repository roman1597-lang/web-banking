// Fakes for the call pages' tests: 8x8's script and the notices socket.
// A test file replaces the real modules with them:
//   vi.mock('../api/jitsi', async (original) => ({
//     ...(await original<object>()), ...(await import('../test-calls')).fakeJitsi,
//   }));
//   vi.mock('../auth/Notices', async () => (await import('../test-calls')).fakeNotices);
import { act } from '@testing-library/react';
import type { Answer } from './test-utils';

/** One opened call screen; `fire.<event>()` = Jitsi sends that event. */
type Opened = {
  domain: string;
  options: Record<string, unknown>;
  disposed: boolean;
  commands: string[]; // sent to Jitsi, such as `hangup`
  fire: Record<string, (data?: { displayName: string }) => void>;
};

/** Every call screen the page opened; `fails` = the script does not load;
 * `silent` = Jitsi does not say that a hang-up is done. */
export const jitsi = { opened: [] as Opened[], fails: false, silent: false };
export function resetJitsi() {
  jitsi.opened.length = 0;
  jitsi.fails = false;
  jitsi.silent = false;
}

class FakeCall {
  call: Opened;
  constructor(domain: string, options: Record<string, unknown>) {
    this.call = { domain, options, disposed: false, commands: [], fire: {} };
    jitsi.opened.push(this.call);
  }
  addListener(event: string, fn: () => void) {
    this.call.fire[event] = fn;
  }
  executeCommand(name: string) {
    this.call.commands.push(name);
    if (name === 'hangup' && !jitsi.silent) this.call.fire.readyToClose?.();
  }
  dispose() {
    this.call.disposed = true;
  }
}
export const fakeJitsi = {
  loadJitsi: async () => {
    if (jitsi.fails) throw new Error('no script');
    return FakeCall;
  },
};

const listeners = new Set<(callId: string) => void>();
export const fakeNotices = {
  useNotices: () => ({
    online() {}, offline() {}, reload() {}, onReload: () => () => {},
    onCallEnded(fn: (callId: string) => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  }),
};
/** The server pushes `call:ended`. */
export const ended = (callId: string) => act(() => listeners.forEach((fn) => fn(callId)));

/** `POST /calls`' 201. */
export const CALL: Answer = {
  status: 201,
  body: { callId: 'c1', appId: 'app', room: 'room1', token: 'a.b.c', answerWithinSeconds: 900 },
};
/** An error answer. */
export const fail = (status: number, code: string, headers?: Record<string, string>): Answer => ({
  status, headers, body: { code, message: 'server text, never shown' },
});
