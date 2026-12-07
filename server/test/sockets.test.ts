// The Socket.IO handshake (contract `docs/asyncapi.yaml`, D131): who may
// connect, where a notice goes, and when the server closes a socket. One
// success and four errors (D99). Each test runs a real HTTP server on a
// free port (socket-helpers.ts).

import request = require('supertest');
import { afterEach, describe, expect, it } from '@jest/globals';
import { SignJWT } from 'jose';
import type { Socket } from 'socket.io-client';
import { ACCESS_LIFETIME_S } from '../src/services/tokens';
import { SOCKET_PATH, type TransactionView } from '../src/sockets';
import { TEST_APP_ORIGIN, validBody } from './helpers';
import { addVerified, receiver } from './transfer-helpers';
import { loggedIn } from './session';
import { asBrowser, closeAll, connect, outcome, serve } from './socket-helpers';

afterEach(closeAll);

/** A logged-in account's app, served on a real port with its sockets. */
const served = async () => serve(await loggedIn());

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
    // APP_ORIGIN's page may read the answer, with cookies (D7: the local
    // E2E's page and API are two origins), and never with `*`.
    const ours = await request(s.server)
      .get(`${SOCKET_PATH}/?EIO=4&transport=polling`)
      .set('Origin', TEST_APP_ORIGIN);
    expect(ours.status).toBe(200);
    expect(ours.headers['access-control-allow-origin']).toBe(TEST_APP_ORIGIN);
    expect(ours.headers['access-control-allow-credentials']).toBe('true');
    // A WebSocket upgrade passes no CORS check: allowRequest must refuse it.
    const ws = connect(s.url, { ...asBrowser(s.access), origin: evil }, true);
    expect(await outcome(ws)).not.toBe('connected');
  });

  it('an open socket is closed at its token\'s exp (D133)', async () => {
    const s = await served();
    // 300 ms of the token's 15 minutes left (the app's clock, D81).
    s.clock.advance(ACCESS_LIFETIME_S * 1000 - 300);
    // Counted from before the connect: the server's timer starts when the
    // socket connects, so a stall before the client hears of it would
    // shorten the wait we see (#308's review).
    const opened = Date.now();
    const socket = connect(s.url, asBrowser(s.access));
    expect(await outcome(socket)).toBe('connected');
    // The server's own close: the reason the client refreshes on (D133).
    const reason = await new Promise<string>((done) =>
      socket.on('disconnect', done),
    );
    expect(reason).toBe('io server disconnect');
    // Not before the token's end (a timer may run 1 ms early).
    expect(Date.now() - opened).toBeGreaterThanOrEqual(150);
  });
});
