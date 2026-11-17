// The only place that listens (D81). It reads server/.env through
// node --env-file (npm start, D70) and wires the real dependencies.
import { createApp } from './app';
import { systemClock } from './clock';
import { loadSettings } from './config';
import { createEtherealMailer } from './mailer-ethereal';
import { seedUsers } from './seed';
import { createMemoryStore } from './store/memory';

async function main(): Promise<void> {
  const settings = loadSettings(process.env);
  const store = createMemoryStore();
  if (settings.seed) {
    await seedUsers(store, settings.seed);
    console.log(`Seed users (D98): ${settings.seed.email}, ${settings.seed.receiverEmail}`);
  }
  const app = createApp({
    store,
    mailer: await createEtherealMailer(),
    clock: systemClock,
    config: { passcodeKey: settings.passcodeKey, jwtSecret: settings.jwtSecret, secureCookies: settings.secureCookies },
  });
  app.listen(settings.port, () => console.log(`API on http://localhost:${settings.port}/api`));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
