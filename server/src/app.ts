// The app, built from its dependencies (D81): tests pass a store on the
// in-memory replica set, a fake mailer, a fake clock and throwaway config;
// server.ts passes the real ones and is the only caller of listen. The
// notifier's Socket.IO server is built beside the app (sockets.ts) and
// shares its HTTP server. The client runs on another origin of the same
// site (D7), so CORS and the Origin check come first (cross-origin.ts).

// `express` (default import) is the function that creates an app. `Express`
// is its type; the inline `type` keyword marks it as type-only.
// `{ type Express }` inside the braces = a type-only name from the same line.
import express, { type Express } from 'express';
// Each `import type` below brings a shape or type only; nothing is loaded
// at runtime for them.
import type { Assistant } from './assistant/run';
import type { Clock } from './clock';
import type { Config } from './config';
import type { CallSettings } from './config-calls';
// The two D7 steps: CORS for APP_ORIGIN, then the 403 for any other origin.
import { corsFor, rejectForeignOrigin } from './cross-origin';
// `{ ApiError, errorHandler }` = two real things from errors.ts.
import { ApiError, errorHandler } from './errors';
import type { Llm } from './llm';
import type { Mailer } from './mailer';
// The notice sender (D131); a type only, so no import cycle at run time.
import type { Notifier } from './sockets';
// Each router function is a real value (code) imported from its file.
import { accountRoutes } from './routes/account';
import { authRoutes } from './routes/auth';
import { callRoutes } from './routes/calls';
import { chatRoutes } from './routes/chat';
import { healthRoutes } from './routes/health';
import { transferRoutes } from './routes/transfers';
import type { ScoreSink } from './scores';
import type { Store } from './store/store';
import { trustSetting } from './trusted-proxies';

// "Deps" = dependencies: everything the app needs from outside. Passing them
// in (dependency injection) lets tests swap each one for a fake.
// `export` lets other files name this type (auth.ts and routes use it).
export interface Deps {
  store: Store; // where accounts and transfers are kept
  mailer: Mailer; // how passcodes are sent
  clock: Clock; // what time it is
  config: Config; // secrets and flags
  notifier: Notifier; // pushes transfer notices over Socket.IO (D131)
  // Undefined = chat is off and answers 503 (D143). Not `chat?`: leaving
  // it out would turn chat off by mistake, so typecheck refuses that.
  chat: ChatModel | undefined;
  // Undefined = tracing is off: a vote is saved, and no score is sent
  // (D160). Not `scores?`, for the same reason as `chat`.
  scores: ScoreSink | undefined;
  // Undefined = the assistant is off and the FAQ bot answers POST /chat
  // too (D177). Not `assistant?`, for the same reason as `chat`.
  assistant: Assistant | undefined;
  // Undefined = calls are off and answer 503 (D203). Not `calls?`, for the
  // same reason as `chat`.
  calls: CallSettings | undefined;
}

/** The chatbot's model and the rules it answers by (its system prompt).
 * One value, so a model can never answer without its rules. */
export interface ChatModel {
  llm: Llm;
  rules: string;
}

// Builds a configured Express app and returns it WITHOUT starting a server.
// Tests can call it and send requests directly.
// `(deps: Deps): Express` = takes the Deps bundle, returns an Express app.
export function createApp(deps: Deps): Express {
  // `express()` creates a new, empty app. `const` = the name is fixed.
  const app = express();
  // Remove the "X-Powered-By: Express" header, which tells attackers the
  // framework.
  app.disable('x-powered-by');
  // D119, WB-112: `trust proxy` decides which X-Forwarded-For address is
  // `req.ip`: a hop count, or Render's and Cloudflare's ranges in production
  // (`trusted-proxies.ts`). 0 = the socket's own address.
  app.set('trust proxy', trustSetting(deps.config.trustProxy ?? 0));
  // D7, before anything reads the request: CORS answers preflights and
  // adds the Access-Control-* headers (errors included, so the client can
  // read their code); the Origin check stops a foreign POST before its body
  // is parsed.
  app.use(corsFor(deps.config.appOrigin));
  app.use(rejectForeignOrigin(deps.config.appOrigin));
  // Middleware that reads a JSON request body into `req.body`.
  // A "middleware" is a step every request passes through, in order.
  app.use(express.json());
  // Mount each router under the prefix `/api`: a route '/account' becomes
  // `/api/account`. Each routes function receives `deps` and returns a Router.
  app.use('/api', authRoutes(deps));
  app.use('/api', accountRoutes(deps));
  app.use('/api', transferRoutes(deps));
  app.use('/api', chatRoutes(deps));
  app.use('/api', callRoutes(deps));
  app.use('/api', healthRoutes()); // D121: needs no deps
  // Anything no route answered (D96): JSON, like every other error.
  // Express runs middleware in order; a request reaches this one only if no
  // route above replied. `_req`, `_res` start with `_` = "unused parameter".
  // `next(new ApiError(...))` passes a 404 error on to the error handler.
  // The pages are the static site's job (D7): every path is API or 404.
  app.use((_req, _res, next) =>
    next(new ApiError(404, 'NOT_FOUND', 'There is no such route.')),
  );
  // A middleware with 4 parameters is an error handler. It must come last.
  app.use(errorHandler);
  // Hand the finished app back to the caller.
  return app;
}
