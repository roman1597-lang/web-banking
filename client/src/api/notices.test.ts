// The tab's transfer notices (contract docs/asyncapi.yaml, D131-D134),
// with a fake socket: the toast text, the reload on each notice and each
// connect (D134), the refresh-then-reconnect after the server's close at
// the token's end (D133) or a NOT_LOGGED_IN handshake, and stop (Log out,
// unmount): the socket closed, nothing done after it.
import { describe, expect, it, vi } from 'vitest';
import type { components } from './schema';
import { noticeText, startNotices, type NoticeSocket } from './notices';

type Transaction = components['schemas']['Transaction'];

/** A socket whose events the test fires by hand. */
function fakeSocket() {
  // One handler per event name, as `startNotices` registers them.
  const handlers = new Map<string, (arg?: unknown) => void>();
  const socket = {
    connects: 0, // how often connect() was called
    disconnects: 0,
    on(event: string, fn: (arg?: unknown) => void) {
      handlers.set(event, fn);
      return socket;
    },
    connect() {
      socket.connects += 1;
      return socket;
    },
    disconnect() {
      socket.disconnects += 1;
      return socket;
    },
    /** The server or the network does `event`. */
    fire(event: string, arg?: unknown) {
      handlers.get(event)?.(arg);
    },
  };
  return socket;
}

const received: Transaction = {
  id: 't1',
  amountAgorot: 1050, // +: this tab's account got money
  counterpartyEmail: 'dana@example.com',
  createdAt: '2026-11-29T08:00:00Z',
};

/** Starts the notices on a fake socket; the spies record the calls. */
function started(refreshOk = true) {
  const socket = fakeSocket();
  const deps = {
    socket: socket as unknown as NoticeSocket,
    refresh: vi.fn(async () => refreshOk),
    onNotice: vi.fn(),
    onCallEnded: vi.fn(),
    reload: vi.fn(),
  };
  const notices = startNotices(deps);
  return { ...deps, socket, notices }; // the fake, with its `fire`
}

// `await Promise.resolve()` twice: let the refresh's promise settle.
const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('noticeText', () => {
  it('money received: "₪10.50 from <email>"; money sent: no toast', () => {
    expect(noticeText(received)).toBe('₪10.50 from dana@example.com');
    expect(noticeText({ ...received, amountAgorot: -1050 })).toBeNull();
  });
});

describe('startNotices', () => {
  it('connects once; each notice is shown and reloads the account', () => {
    const s = started();
    expect(s.socket.connects).toBe(1);
    s.socket.fire('transfer:received', received);
    expect(s.onNotice).toHaveBeenCalledWith(received);
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it('call:ended passes the call on, and reloads nothing (D209)', () => {
    const s = started();
    s.socket.fire('call:ended', { callId: 'c1' });
    expect(s.onCallEnded).toHaveBeenCalledWith('c1');
    expect(s.reload).not.toHaveBeenCalled();
    s.notices.stop();
    s.socket.fire('call:ended', { callId: 'c2' });
    expect(s.onCallEnded).toHaveBeenCalledTimes(1);
  });

  it('every connect, the first and each reconnect, reloads (D134)', () => {
    const s = started();
    s.socket.fire('connect');
    s.socket.fire('disconnect', 'transport close'); // the network dropped
    s.socket.fire('connect'); // Socket.IO reconnected by itself
    expect(s.reload).toHaveBeenCalledTimes(2);
    // A network drop needs no refresh: Socket.IO retries on its own.
    expect(s.refresh).not.toHaveBeenCalled();
  });

  it("the server's close at exp: refresh, then connect again (D133)", async () => {
    const s = started();
    s.socket.fire('connect');
    s.socket.fire('disconnect', 'io server disconnect');
    await settle();
    expect(s.refresh).toHaveBeenCalledTimes(1);
    expect(s.socket.connects).toBe(2);
    // The refresh fails (another tab spent the token first, D32): connect
    // anyway, with the cookie that tab left in the shared jar.
    const lost = started(false);
    lost.socket.fire('disconnect', 'io server disconnect');
    await settle();
    expect(lost.socket.connects).toBe(2);
    // The session really is over: refused, and no second refresh (no loop).
    lost.socket.fire('connect_error', new Error('NOT_LOGGED_IN'));
    await settle();
    expect(lost.refresh).toHaveBeenCalledTimes(1);
    expect(lost.socket.connects).toBe(2);
  });

  it('NOT_LOGGED_IN at the handshake: one refresh and retry, no loop', async () => {
    const s = started();
    s.socket.fire('connect_error', new Error('NOT_LOGGED_IN'));
    await settle();
    expect(s.socket.connects).toBe(2);
    // Refused again with no connect between: no second refresh.
    s.socket.fire('connect_error', new Error('NOT_LOGGED_IN'));
    await settle();
    expect(s.refresh).toHaveBeenCalledTimes(1);
    expect(s.socket.connects).toBe(2);
    // Another error (no network): Socket.IO's own retry, no refresh.
    s.socket.fire('connect_error', new Error('xhr poll error'));
    await settle();
    expect(s.refresh).toHaveBeenCalledTimes(1);
  });

  it('stop (Log out, unmount): closes the socket, then ignores it', async () => {
    const s = started();
    s.socket.fire('disconnect', 'io server disconnect'); // a refresh starts
    s.notices.stop(); // before the refresh answers
    await settle();
    expect(s.socket.disconnects).toBe(1);
    expect(s.socket.connects).toBe(1); // no reconnect after stop
    s.socket.fire('transfer:received', received);
    s.socket.fire('connect');
    expect(s.onNotice).not.toHaveBeenCalled();
    expect(s.reload).not.toHaveBeenCalled();
  });
});
