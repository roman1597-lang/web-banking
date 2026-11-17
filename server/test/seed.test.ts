// Dev seed users (D98): with the SEED_ settings, the server starts with two
// verified accounts, so the Postman runner can log in without a mailbox.
// Production refuses them: the start fails instead.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import { loadSettings } from '../src/config';
import { buildApp } from './helpers';
import { seedUsers } from '../src/seed';

const env = {
  PASSCODE_KEY: 'test-only-passcode-key-0123456789-abcdefghijklmnop',
  JWT_SECRET: 'test-only-jwt-secret-9876543210-ZYXWVUTSRQPONMLKJIHG',
  SEED_EMAIL: 'Seed@Example.com',
  SEED_RECEIVER_EMAIL: 'receiver@example.com',
  SEED_PASSWORD: 'seed password for dev only',
};

describe('dev seed users (D98)', () => {
  it('both seed accounts can log in, and the sender cannot sign up again (409)', async () => {
    const settings = loadSettings(env);
    expect(settings.seed).toBeDefined();
    const { app, store } = buildApp();
    if (settings.seed) await seedUsers(store, settings.seed);
    for (const email of ['seed@example.com', 'receiver@example.com']) {
      const res = await request(app).post('/api/auth/login').send({ email, password: env.SEED_PASSWORD });
      expect(res.status).toBe(200);
    }
    const again = await request(app).post('/api/auth/signup').send({ email: 'seed@example.com', password: env.SEED_PASSWORD, phone: '+972501234567' });
    expect(again.status).toBe(409);
  });

  it('NODE_ENV=production with SEED_ settings stops the start', () => {
    expect(() => loadSettings({ ...env, NODE_ENV: 'production' })).toThrow(/development only/);
  });

  it('a partial seed (one SEED_ setting missing) stops the start', () => {
    const { SEED_RECEIVER_EMAIL: _omitted, ...partial } = env;
    expect(() => loadSettings(partial)).toThrow(/SEED_/);
  });

  it('no SEED_ settings: no seed users', () => {
    const { SEED_EMAIL: _a, SEED_RECEIVER_EMAIL: _b, SEED_PASSWORD: _c, ...plain } = env;
    expect(loadSettings(plain).seed).toBeUndefined();
  });
});
