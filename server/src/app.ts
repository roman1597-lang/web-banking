// The app, built from its dependencies (D81): tests pass the in-memory
// store, a fake mailer, a fake clock and throwaway config; server.ts passes
// the real ones and is the only caller of listen. No CORS: the client is
// served from the same site (D5).
import express, { type Express } from 'express';
import type { Clock } from './clock';
import type { Config } from './config';
import { errorHandler } from './errors';
import type { Mailer } from './mailer';
import { authRoutes } from './routes/auth';
import type { Store } from './store/store';

export interface Deps {
  store: Store;
  mailer: Mailer;
  clock: Clock;
  config: Config;
}

export function createApp(deps: Deps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());
  app.use('/api', authRoutes(deps));
  app.use(errorHandler);
  return app;
}
