// The Socket.IO handshake (contract `docs/asyncapi.yaml`, D131): who may
// connect, and where a notice goes. One success and three errors; the
// fourth error, the socket closed at its token's `exp` (D133), comes with
// the emit. Each test runs a real HTTP server on a free port, because
// Socket.IO needs one (supertest alone opens no socket).

import request = require('supertest');
import { afterEach, describe, expect, it } from '@jest/globals';
// `createServer` = Node's HTTP server; `AddressInfo` = its port, a type.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SignJWT } from 'jose';
// The client library, as the browser will use it (same version as server).
import { io, type Socket } from 'socket.io-client';
import { ACCESS_LIFETIME_S } from '../src/services/tokens';
import { SOCKET_PATH, type TransactionView } from '../src/sockets';
import { TEST_APP_ORIGIN, validBody } from './helpers';
import { addVerified, receiver } from './transfer-helpers';
import { loggedIn } from './session';

// Everything a test opened, closed after it (open sockets keep Jest alive).
const toClose: Array<() => unknown> = [];
afterEach(async () => {
  // `.splice(0)` empties the list and returns what was in it.
  for (const close of toClose.splice(0).reverse()) await close();
});

/** A logged-in account's app, served on a real port with its sockets. */
async function served() {
  const built = await loggedIn();
  const server = createServer(built.app);
  built.sockets.attach(server);
  // Port 0 = any free port; wait until it listens.
  await new Promise<void>((done) => server.listen(0, done));
  // `io.close()` closes every socket and the HTTP server too.
  toClose.push(() => built.sockets.close());
  const { port } = server.address() as AddressInfo;
  return { ...built, server, url: `http://localhost:${port}` };
}

/** A client socket with these handshake headers; no automatic retries. */
function connect(url: string, headers: Record<string, string>, ws = false) {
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

/** Resolves on `connect`, or with the `connect_error` message. */
function outcome(socket: Socket): Promise<string> {
  return new Promise((done) => {
    socket.on('connect', () => done('connected'));
    socket.on('connect_error', (err) => done(err.message));
  });
}

const asBrowser = (access: string) => ({
  cookie: `access_token=${access}`,
  origin: TEST_APP_ORIGIN, // what the site's page sends
});

const view = (amountAgorot: number): TransactionView => ({
  id: '6738a1f0c2e4b5d6a7f80912',
  amountAgorot,
  counterpartyEmail: 'someone@example.com',
  createdAt: '2100-01-01T12:00:00.000Z',
});

describe('Socket.IO handshake and rooms (D131)', () => {
  it('a cookie connects; a notice reaches only its own account', async () => {
    const s = await served();
    const otherAccess = await addVerified(s.app, s.mailer, receiver);
    // Two tabs of one account, and a second account.
    const tab = () => connect(s.url, asBrowser(s.access));
    const tabs = [tab(), tab()];
    const other = connect(s.url, asBrowser(otherAccess));
    for (const socket of [...tabs, other]) {
      expect(await outcome(socket)).toBe('connected');
    }
    // Wait for each first notice before sending.
    const first = (socket: Socket) =>
      new Promise<TransactionView>((done) =>
        socket.once('transfer:received', done),
      );
    const got = [...tabs, other].map(first);
    s.sockets.notifier.transferReceived(validBody.email, view(1050));
    s.sockets.notifier.transferReceived(receiver, view(-2000));
    // Both tabs get their account's notice.
    expect(await got[0]).toEqual(view(1050));
    expect(await got[1]).toEqual(view(1050));
    // The other account's FIRST notice is its own: had 1050 gone to every
    // socket (`io.emit`), it would have come first on this connection too.
    expect(await got[2]).toEqual(view(-2000));
  });

  it('no cookie: connect_error NOT_LOGGED_IN', async () => {
    const s = await served();
    const socket = connect(s.url, { origin: TEST_APP_ORIGIN });
    expect(await outcome(socket)).toBe('NOT_LOGGED_IN');
    // Refused by the middleware: the client stays down (no retry).
    expect(socket.active).toBe(false);
  });

  it('a forged or expired token: NOT_LOGGED_IN', async () => {
    const s = await served();
    // The verdict of a socket with this access token.
    const tryToken = (access: string) =>
      outcome(connect(s.url, asBrowser(access)));
    // A token with every right claim, signed with another key.
    const forged = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(validBody.email)
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode('another-secret-0123456789-abcdefghij'));
    expect(await tryToken(forged)).toBe('NOT_LOGGED_IN');
    // The edge (D32): 1 s before the access token's end it still connects,
    s.clock.advance((ACCESS_LIFETIME_S - 1) * 1000);
    expect(await tryToken(s.access)).toBe('connected');
    // and 1 s after it, it is refused.
    s.clock.advance(2000);
    expect(await tryToken(s.access)).toBe('NOT_LOGGED_IN');
  });

  it('a foreign Origin: HTTP 403 on polling and on WebSocket', async () => {
    const s = await served();
    const evil = 'https://evil.example';
    // The first handshake request, as Engine.IO's long-polling sends it.
    const res = await request(s.server)
      .get(`${SOCKET_PATH}/?EIO=4&transport=polling`)
      .set('Cookie', `access_token=${s.access}`)
      .set('Origin', evil);
    expect(res.status).toBe(403);
    expect(JSON.parse(res.text)).toMatchObject({ message: 'FOREIGN_ORIGIN' });
    // A WebSocket upgrade passes no CORS check: allowRequest must refuse it.
    const ws = connect(s.url, { ...asBrowser(s.access), origin: evil }, true);
    expect(await outcome(ws)).not.toBe('connected');
  });
});
