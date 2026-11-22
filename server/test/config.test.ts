// APP_ORIGIN (D7): the one origin that CORS and the Origin check allow.
// Both compare it with the browser's Origin header by `===`, so it must be
// an exact origin: scheme + lowercase host + port, no path, no slash.
// Production needs https. Unset, it is the Vite dev server.

import { describe, expect, it } from '@jest/globals';
import { loadSettings } from '../src/config';

// Fake settings that pass every other check.
const env = {
  PASSCODE_KEY: 'test-only-passcode-key-0123456789-abcdefghijklmnop',
  JWT_SECRET: 'test-only-jwt-secret-9876543210-ZYXWVUTSRQPONMLKJIHG',
  // Never dialled: loadSettings only checks its scheme.
  MONGODB_URI: 'mongodb://127.0.0.1:1/never-used',
};

describe('APP_ORIGIN (D7)', () => {
  it('unset: the Vite dev server, http://localhost:5173', () => {
    expect(loadSettings(env).appOrigin).toBe('http://localhost:5173');
  });

  it('an exact origin passes; any other form stops the start', () => {
    const ok = 'https://app.bank.test';
    expect(loadSettings({ ...env, APP_ORIGIN: ok }).appOrigin).toBe(ok);
    // A browser's Origin has no path or trailing slash, a lowercase host,
    // and no default port, so each of these would match no request.
    for (const bad of [
      'https://app.bank.test/',
      'https://app.bank.test/login',
      'https://App.bank.test',
      'https://app.bank.test:443',
      'app.bank.test',
      '*',
    ]) {
      expect(() => loadSettings({ ...env, APP_ORIGIN: bad })).toThrow(
        /APP_ORIGIN/,
      );
    }
  });

  it('production needs an https origin, set on purpose', () => {
    const prod = { ...env, NODE_ENV: 'production' };
    // The dev default is http, so production cannot run on it.
    expect(() => loadSettings(prod)).toThrow(/https/);
    expect(() =>
      loadSettings({ ...prod, APP_ORIGIN: 'http://app.bank.test' }),
    ).toThrow(/https/);
    const ok = 'https://app.bank.test';
    expect(loadSettings({ ...prod, APP_ORIGIN: ok }).appOrigin).toBe(ok);
  });
});
