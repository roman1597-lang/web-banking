// Shared setup for the Socket.IO tests (D131): a real HTTP server on a free
// port (Socket.IO needs one; supertest alone opens no socket), client
// sockets as the browser opens them, and the waits the tests use. Silence
// is never shown by a sleep: a later event on the same connection, the
// marker, proves nothing came before it (Socket.IO keeps each connection's
// events in order).

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
// The client library, as the browser will use it (same version as server).
import { io, type Socket } from 'socket.io-client';
import {
  SOCKET_PATH,
  type Sockets,
  type TransactionView,
} from '../src/sockets';
import { TEST_APP_ORIGIN } from './helpers';

// Everything a test opened; each test file runs `afterEach(closeAll)`,
// since an open socket or server keeps Jest alive.
const toClose: Array<() => unknown> = [];

/** Closes what the test opened, newest first. */
export async function closeAll(): Promise<void> {
  // `.splice(0)` empties the list and returns what was in it.
  for (const close of toClose.splice(0).reverse()) await close();
}

/** Serves `built.app` and its sockets on a free port; returns its URL. */
// `T extends {...}` = any object with at least these two fields; the
// caller gets its own object back, with `server` and `url` added.
export async function serve<T extends { app: object; sockets: Sockets }>(
  built: T,
) {
  // `as never`: Express's app is a valid request handler for Node.
  const server = createServer(built.app as never);
  built.sockets.attach(server);
  // Port 0 = any free port; wait until it listens.
  await new Promise<void>((done) => server.listen(0, done));
  // `io.close()` closes every socket and the HTTP server too.
  toClose.push(() => built.sockets.close());
  const { port } = server.address() as AddressInfo;
  return { ...built, server, url: `http://localhost:${port}` };
}

/** The headers the site's page sends: the login cookie, its own Origin. */
export const asBrowser = (access: string) => ({
  cookie: `access_token=${access}`,
  origin: TEST_APP_ORIGIN,
});

/** A client socket with these handshake headers; no automatic retries. */
export function connect(
  url: string,
  headers: Record<string, string>,
  ws = false,
) {
  const socket = io(url, {
    path: SOCKET_PATH,
    extraHeaders: headers, // Node only: a browser sets its own
    reconnection: false,
    // ws: WebSocket at once, skipping HTTP long-polling.
    ...(ws && { transports: ['websocket'] }),
  });
  toClose.push(() => socket.close());
  return socket;
}

/** Resolves once connected, or with the `connect_error` message. */
export function outcome(socket: Socket): Promise<string> {
  // `connect` fires once. A test that opens several sockets and waits for
  // each in turn would miss one that connected earlier, and time out.
  if (socket.connected) return Promise.resolve('connected');
  return new Promise((done) => {
    socket.on('connect', () => done('connected'));
    socket.on('connect_error', (err) => done(err.message));
  });
}

/** A connected socket for `access`; fails the test if it is refused. */
export async function online(url: string, access: string): Promise<Socket> {
  const socket = connect(url, asBrowser(access));
  const result = await outcome(socket);
  if (result !== 'connected') throw new Error(`socket refused: ${result}`);
  return socket;
}

/** Records every `transfer:received`; `next()` waits for the next one. */
export function inbox(socket: Socket) {
  const got: TransactionView[] = []; // every event so far, in order
  const waiting: Array<(view: TransactionView) => void> = [];
  socket.on('transfer:received', (view: TransactionView) => {
    got.push(view);
    // Hand it to the oldest waiter, if any.
    waiting.shift()?.(view);
  });
  let read = 0; // how many events `next()` has handed out
  return {
    got,
    /** The next event not yet read (already here, or the next to come). */
    next(): Promise<TransactionView> {
      const index = read++;
      const here = got[index];
      if (here) return Promise.resolve(here);
      return new Promise((done) => waiting.push(done));
    },
  };
}
