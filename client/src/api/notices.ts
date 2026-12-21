// The tab's transfer notices (contract docs/asyncapi.yaml, D131-D134):
// pure logic over a socket, so Vitest checks it with a fake one (D109).
// The React wiring (one socket per tab, the toast) is NoticesProvider.
//   - A notice: show it, reload the account.
//   - Each connect, the first and every reconnect: reload the account,
//     since notices sent while the tab was off are not kept (D134).
//   - The server closes the socket at the access token's end (D133), and
//     refuses a handshake with NOT_LOGGED_IN: refresh the login once, then
//     connect again. Any other drop is Socket.IO's own retry.
import { io } from 'socket.io-client';
import { formatShekels } from './money';
import type { components } from './schema';

type Transaction = components['schemas']['Transaction'];

/** The part of socket.io-client's Socket this file uses. */
export interface NoticeSocket {
  // Overloads: one signature per event, so each handler's argument is typed.
  on(event: 'connect', fn: () => void): unknown;
  on(event: 'disconnect', fn: (reason: string) => void): unknown;
  on(event: 'connect_error', fn: (err: Error) => void): unknown;
  on(event: 'transfer:received', fn: (t: Transaction) => void): unknown;
  on(event: 'call:ended', fn: (ended: { callId: string }) => void): unknown;
  connect(): unknown;
  disconnect(): unknown;
}

/** The toast for a notice: only money received gets one. */
export function noticeText(t: Transaction): string | null {
  // The sender's own tabs get the event too (-amount): they only reload.
  if (t.amountAgorot <= 0) return null;
  return `${formatShekels(t.amountAgorot)} from ${t.counterpartyEmail}`;
}

/** The real socket: same origin as the page, or VITE_API_BASE_URL (D7). */
export function openSocket(base: string): NoticeSocket {
  // '' = the page's own origin (D126: the site forwards /api).
  return io(base, {
    path: '/api/socket.io', // the server's path (D126)
    autoConnect: false, // startNotices calls connect()
    withCredentials: true, // send the login cookies to another origin too
    // No `transports`: long-polling first, WebSocket when it can. The
    // deployed site has only polling (docs/deploy.md step 7).
  });
}

/** Wires `socket` and connects it; `stop()` closes it for good. */
export function startNotices(deps: {
  socket: NoticeSocket;
  refresh: () => Promise<boolean>; // POST /auth/refresh; false = session over
  onNotice: (t: Transaction) => void;
  onCallEnded: (callId: string) => void; // support closed a call (D209)
  reload: () => void; // GET /account again
}): { stop(): void } {
  const { socket } = deps;
  let stopped = false; // after stop(): ignore every event
  let retried = false; // one refresh per refusal, until a connect works

  // Refresh the login, then connect again, unless stopped meanwhile.
  // Connect even when the refresh failed: with two tabs, both sockets
  // close at the same `exp` and both refresh at once; the refresh token
  // works once (D32), so one tab loses, yet the winner's new cookie is
  // already in the browser's shared jar. If the session really is over,
  // the handshake answers NOT_LOGGED_IN and `retried` stops there.
  async function refreshAndConnect(): Promise<void> {
    await deps.refresh();
    if (!stopped) socket.connect();
  }

  socket.on('transfer:received', (t) => {
    if (stopped) return;
    deps.onNotice(t);
    deps.reload();
  });
  socket.on('call:ended', ({ callId }) => {
    if (!stopped) deps.onCallEnded(callId);
  });
  socket.on('connect', () => {
    if (stopped) return;
    retried = false; // a working login: a later refusal may refresh again
    deps.reload();
  });
  socket.on('disconnect', (reason) => {
    // Only the server's own close (D133) needs a new token. It counts as
    // the one refresh: a refusal right after it does not refresh again.
    if (stopped || reason !== 'io server disconnect') return;
    retried = true;
    void refreshAndConnect();
  });
  socket.on('connect_error', (err) => {
    // NOT_LOGGED_IN = an expired access cookie; refresh once, never loop.
    if (stopped || err.message !== 'NOT_LOGGED_IN' || retried) return;
    retried = true;
    void refreshAndConnect();
  });
  socket.connect();
  return {
    stop() {
      stopped = true;
      socket.disconnect();
    },
  };
}
