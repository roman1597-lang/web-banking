// Socket.IO for transfer notices (phase 7; contract `docs/asyncapi.yaml`,
// D131). The server only pushes: a client sends no events. Who may connect
// is decided twice, before any socket exists:
//   1. allowRequest: the Origin rule (cross-origin.ts). CORS does not cover
//      WebSocket, so a foreign page's handshake gets HTTP 403 here.
//   2. The middleware: the access cookie, checked as every route checks it
//      (auth.ts). No login = `connect_error` with NOT_LOGGED_IN; the client
//      does not retry by itself (it refreshes, then calls connect()).
// Each socket then joins its account's room, named from the token's `sub`,
// never from anything the client sends; a notice goes only to that room.

// `Server as HttpServer` = import Node's http Server under another name, so
// it does not clash with Socket.IO's own `Server` below. Types only.
import type { Server as HttpServer } from 'node:http';
// Socket.IO's server class (package socket.io 4.8.4).
import { Server } from 'socket.io';
// The shared token check and the shared Origin rule.
import { accessChecker, type Login } from './auth';
import type { Clock } from './clock';
import type { Config } from './config';
import { readCookie } from './cookies';
import { originAllowed } from './cross-origin';

/** The only path the site forwards to the API (D126). */
export const SOCKET_PATH = '/api/socket.io';

/** The spec's `Transaction`: one transfer, signed for its viewer (D132). */
export interface TransactionView {
  id: string; // the transfer's id
  amountAgorot: number; // + received, - sent, integer agorot (D4)
  counterpartyEmail: string; // the other side
  createdAt: string; // ISO 8601 text
}

// The events, typed: the compiler refuses an emit of any other name or
// payload. Server to client: the contract's two messages.
interface ServerToClient {
  // `(view: ...) => void` = the shape of the listener on the client.
  'transfer:received': (view: TransactionView) => void;
  'call:ended': (ended: { callId: string }) => void;
}
// Client to server: none (`Record<string, never>` = an object with no
// usable keys), so a handler for a client event cannot be written.
type ClientToServer = Record<string, never>;
// Per-socket data the middleware stores: the logged-in email and the
// token's end (a `Login`, auth.ts).
type SocketData = Login;

/** How the app sends a notice; Deps carries it (app.ts). */
export interface Notifier {
  /** Push `view` to every tab logged in as `email`. */
  transferReceived(email: string, view: TransactionView): void;
  /** Tell every tab of the customer `email` that support closed the call
   * (D209). The id only: no room and no token. */
  callEnded(email: string, callId: string): void;
}

/** The Socket.IO server, not yet listening, and its notifier. */
export interface Sockets {
  notifier: Notifier;
  /** Serve SOCKET_PATH on `server` (server.ts; a test's server). */
  attach(server: HttpServer): void;
  /** Close every socket and the attached server. */
  close(): Promise<void>;
}

// The room of one account. A prefix keeps it apart from the room Socket.IO
// makes for each socket id.
const roomOf = (email: string) => `account:${email}`;

/** Builds the socket server from the same config and clock as the app. */
// `{ config: Config; clock: Clock }` = only the two things it needs.
export function createSockets(deps: { config: Config; clock: Clock }): Sockets {
  // The generics name the event maps above; the 3rd is server-to-server
  // events (none: one process).
  const io = new Server<ClientToServer, ServerToClient, object, SocketData>({
    path: SOCKET_PATH,
    // Do not serve the client library at SOCKET_PATH/socket.io.js: the
    // client bundles it from npm.
    serveClient: false,
    // CORS for exactly APP_ORIGIN, with cookies, as the routes (D7): a
    // page on another origin of the site (the local E2E's) may then READ
    // the polling answers. It guards nothing: allowRequest below refuses
    // a foreign Origin before any answer, and WebSocket has no CORS.
    cors: { origin: [deps.config.appOrigin], credentials: true },
    // Runs on the handshake's first request, the one with no session id
    // yet: a polling GET or a direct WebSocket. Later polls and the upgrade
    // carry that id, which a foreign page never gets to read.
    // `callback(message, success)`: success false = HTTP 403 with `message`.
    allowRequest: (req, callback) =>
      callback(
        'FOREIGN_ORIGIN',
        originAllowed(req.headers.origin, deps.config.appOrigin),
      ),
  });
  // Build the token check once.
  const check = accessChecker(deps);
  // `io.use` = a middleware for each new socket, before it connects.
  // `socket.request` = the handshake's HTTP request, cookies included.
  io.use(async (socket, next) => {
    const login = await check(readCookie(socket.request, 'access_token'));
    // `next(error)`: refused; the client gets `connect_error` with this
    // message. `return` stops here.
    if (!login) return next(new Error('NOT_LOGGED_IN'));
    // Keep the login on the socket for the connection handler.
    socket.data = login;
    // `next()` with no argument: let it connect.
    next();
  });
  // A socket that passed the middleware joins its account's room.
  io.on('connection', (socket) => {
    // `void` = the returned value (nothing, with the in-memory adapter) is
    // ignored on purpose.
    void socket.join(roomOf(socket.data.email));
    // D133: no socket outlives its token. At the token's end the server
    // closes it; the client sees `io server disconnect`, refreshes, then
    // reconnects with the new cookie. The wait is measured on the app's
    // clock (D81), so a test can start a socket 300 ms before the end.
    const left = socket.data.expiresAt.getTime() - deps.clock.now().getTime();
    // `disconnect(true)` = close the whole connection, not one namespace.
    const timer = setTimeout(() => socket.disconnect(true), left);
    // A socket closed earlier (Log out, a closed tab) stops its timer, so
    // no timer is left behind for each socket ever opened.
    socket.on('disconnect', () => clearTimeout(timer));
  });
  return {
    notifier: {
      // `io.to(room).emit(...)` = send to that room only, never `io.emit`,
      // which sends to every socket.
      transferReceived: (email, view) => {
        io.to(roomOf(email)).emit('transfer:received', view);
      },
      callEnded: (email, callId) => {
        io.to(roomOf(email)).emit('call:ended', { callId });
      },
    },
    // `io.attach` hooks into `server`: requests on SOCKET_PATH go to
    // Socket.IO, every other request still reaches Express.
    attach: (server) => {
      io.attach(server);
    },
    close: () => io.close(),
  };
}
