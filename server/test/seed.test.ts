// Dev seed users (D98): with the SEED_ settings, the server starts with two
// verified accounts, so the Postman runner can log in without a mailbox.
// Production refuses them: the start fails instead.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import { loadSettings } from '../src/config';
import { buildApp } from './helpers';
import { seedUsers } from '../src/seed';

// Fake settings to feed loadSettings. The SEED_ values are the test accounts.
const env = {
  PASSCODE_KEY: 'test-only-passcode-key-0123456789-abcdefghijklmnop',
  // Never dialled: loadSettings only checks its scheme.
  MONGODB_URI: 'mongodb://127.0.0.1:1/never-used',
  JWT_SECRET: 'test-only-jwt-secret-9876543210-ZYXWVUTSRQPONMLKJIHG',
  // Mixed case on purpose: the server must lowercase it (D62).
  SEED_EMAIL: 'Seed@Example.com',
  SEED_RECEIVER_EMAIL: 'receiver@example.com',
  SEED_PASSWORD: 'seed password for dev only',
};

describe('dev seed users (D98)', () => {
  it(
    'both seed accounts can log in, and the sender ' +
      'cannot sign up again (409)',
    async () => {
      // Read the settings, then make the app and seed its store.
      const settings = loadSettings(env);
      // `toBeDefined()` = the seed is present.
      expect(settings.seed).toBeDefined();
      const { app, store } = await buildApp();
      // `if (x) await ...` = seed only when the settings have a seed.
      if (settings.seed) await seedUsers(store, settings.seed);
      // A restart seeds again against a database that keeps its data
      // (Atlas, D16): the accounts already there are kept, no error.
      if (settings.seed) await seedUsers(store, settings.seed);
      // `for ... of` over both (already lowercased) emails.
      for (const email of ['seed@example.com', 'receiver@example.com']) {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ email, password: env.SEED_PASSWORD });
        expect(res.status).toBe(200);
      }
      // WB-46: the real settings carry no light test cost, and a hash made
      // outside the tests' config uses OWASP's 19 MiB (19456 KiB), 2 passes.
      expect('passwordCost' in settings).toBe(false);
      const seeded = await store.getAccount('seed@example.com');
      expect(seeded?.passwordHash).toMatch(
        /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/,
      );
      // Signing up with an existing verified email must give 409 EMAIL_TAKEN.
      const again = await request(app).post('/api/auth/signup').send({
        email: 'seed@example.com',
        password: env.SEED_PASSWORD,
        phone: '+972501234567',
      });
      expect(again.status).toBe(409);
    },
  );

  // `() => { expect(() => ...).toThrow(...) }`: the inner arrow function is
  // needed, because `toThrow` must call the code to see if it throws.
  it('NODE_ENV=production with SEED_ settings stops the start', () => {
    // `{ ...env, NODE_ENV: 'production' }` = a copy of env with one more field.
    expect(() => loadSettings({ ...env, NODE_ENV: 'production' })).toThrow(
      /development only/,
    );
  });

  it('a partial seed (one SEED_ setting missing) stops the start', () => {
    // `const { X: _omitted, ...partial } = env` = take X out (unused, hence the
    // underscore) and keep the rest in `partial`.
    const { SEED_RECEIVER_EMAIL: _omitted, ...partial } = env;
    expect(() => loadSettings(partial)).toThrow(/SEED_/);
  });

  it('no SEED_ settings: no seed users', () => {
    // Remove all three SEED_ fields by destructuring them out.
    const {
      SEED_EMAIL: _a,
      SEED_RECEIVER_EMAIL: _b,
      SEED_PASSWORD: _c,
      ...plain
    } = env;
    // Without the SEED_ fields, `settings.seed` must be undefined.
    expect(loadSettings(plain).seed).toBeUndefined();
  });
});
