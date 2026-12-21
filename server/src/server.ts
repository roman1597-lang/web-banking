// The only place that listens (D81). It reads server/.env through
// node --env-file (npm start, D70) and wires the real dependencies.

// "Wiring" = creating the real store, mailer and clock and handing them to
// createApp. This is the entry point: `node` starts running here.
// Each line imports one function or value from another file in this project.
// `createServer` = Node's HTTP server: Express and Socket.IO share one.
import { createServer } from 'node:http';
import { createApp } from './app';
import { createAssistant } from './assistant/wiring';
import { createChatModel } from './chat-model';
import { systemClock } from './clock';
import { loadSettings } from './config';
import { traceEnvironment } from './config-chat';
import { createEtherealMailer } from './mailer-ethereal';
import { createResendMailer } from './mailer-resend';
import { seedUsers } from './seed';
import { createSockets } from './sockets';
import { createConnection } from 'mongoose';
import { openCheckpointers } from './store/mongo/checkpointers';
import { createMongoStore } from './store/mongo/store';
import { createScoreSink } from './scores';
import { startTracing } from './tracing';

// `main` holds the start-up steps so they can use `await`. (In this module
// style, `await` is only allowed inside an async function.)
// `async function` = returns a Promise; `: Promise<void>` = finishes with no
// value.
async function main(): Promise<void> {
  // `process.env` = the environment variables of this Node process, filled
  // from server/.env by `node --env-file`. loadSettings checks them and
  // throws if one is missing or weak.
  const settings = loadSettings(process.env);
  // D143: chat and tracing are optional; say which one is off, and why.
  for (const line of settings.off) console.warn(line);
  // D143: tracing that cannot start never stops the bank. Only the error's
  // name is logged: its message could hold a setting.
  try {
    if (settings.tracing) {
      const environment = traceEnvironment(process.env);
      startTracing({ ...settings.tracing, environment });
    }
  } catch (err) {
    const name = err instanceof Error ? err.name : 'unknown error';
    console.warn(`Tracing is off: it could not start: ${name}`);
  }
  // Connect before listening (D16): no database, no server. 10 s, then
  // the error below ends the process with exit code 1.
  const connection = await createConnection(settings.mongoUri, {
    serverSelectionTimeoutMS: 10_000,
  })
    .asPromise()
    .catch((err: unknown) => {
      // The driver's message can name the host; the string stays out.
      const name = err instanceof Error ? err.name : 'unknown error';
      throw new Error(`Cannot connect to MongoDB (MONGODB_URI): ${name}`);
    });
  const store = await createMongoStore(connection);
  // Phase 9 (D165): the assistant's checkpointers make their indexes on
  // this connection. If that fails, the assistant is off, a line in the
  // log says so, and the bank starts all the same (D143): this never
  // throws. The assistant below needs them.
  const checkpointers = await openCheckpointers(connection);
  // `settings.seed` exists only if the SEED_ variables were set (dev only).
  if (settings.seed) {
    // `await` waits for the seeding to finish before going on.
    await seedUsers(store, settings.seed);
    // Destructuring: pull `email` and `receiverEmail` out of the object.
    const { email, receiverEmail } = settings.seed;
    // A backtick string (template literal) puts the values into the text.
    console.log(`Seed users (D98): ${email}, ${receiverEmail}`);
  }
  // Pick only the settings the app needs (not `port` or `seed`).
  const config = {
    passcodeKey: settings.passcodeKey,
    jwtSecret: settings.jwtSecret,
    secureCookies: settings.secureCookies,
    // D7: the client's origin, for CORS and the Origin check.
    appOrigin: settings.appOrigin,
    // D119, WB-112: which proxies to believe ('render' on Render).
    trustProxy: settings.trustProxy,
  };
  // D131: the Socket.IO server, with the same config and clock, so a
  // socket's login is checked exactly as a route's.
  const sockets = createSockets({ config, clock: systemClock });
  const bank = { store, clock: systemClock, notifier: sockets.notifier };
  // Build the Express app from its dependencies (an object = "Deps").
  const app = createApp({
    store, // shorthand for `store: store`
    // D112: Resend when its settings are set (always in production);
    // else Ethereal, whose account creation is a network call (`await`).
    mailer: settings.mail
      ? createResendMailer(settings.mail)
      : await createEtherealMailer(),
    clock: systemClock,
    config,
    notifier: sockets.notifier,
    // Claude and its rules together, or undefined with no key: chat then
    // answers 503, and a line from `settings.off` above has said so.
    chat: createChatModel(settings.chatKey),
    // Votes' scores (D160) go where the traces go, with the same keys.
    scores: settings.tracing
      ? createScoreSink(settings.tracing, traceEnvironment(process.env))
      : undefined,
    // Phase 9 (D177): POST /chat's assistant; undefined = it is off, with
    // a start-up line, and the FAQ bot answers there too.
    assistant: createAssistant(bank, settings.chatKey, checkpointers, process.env),
    // Our JaaS account (D203); undefined = calls are off, and a line from
    // `settings.off` above has said why.
    calls: settings.calls,
  });
  // One HTTP server for both (D81): Socket.IO takes the requests on its
  // path (/api/socket.io, D126), Express gets every other one.
  const server = createServer(app);
  sockets.attach(server);
  // Start accepting HTTP connections on the port. The arrow function is a
  // callback that runs once the server is listening.
  // `server.listen(port, callback)`: open the port and wait for calls.
  server.listen(settings.port, () =>
    console.log(`API on http://localhost:${settings.port}/api`),
  );
}

// Run main. It returns a Promise; `.catch(...)` handles a failure (a bad
// setting, a network error) instead of leaving an "unhandled rejection".
// `err: unknown` = we do not know what was thrown (anything can be thrown in
// JS), so we must check before using it.
main().catch((err: unknown) => {
  // `instanceof Error` narrows the type: inside this branch `err.message` is
  // legal. The `? :` is a ternary: condition ? if-true : if-false.
  console.error(err instanceof Error ? err.message : err);
  // Exit code 1 = failure (0 = success), as in any Linux program.
  // `process` is Node's built-in object for the running program.
  process.exit(1);
});
