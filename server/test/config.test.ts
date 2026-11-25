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
// The Resend mailer's settings (D112), which production requires.
const mail = {
  RESEND_API_KEY: 're_test_only_not_a_key',
  MAIL_FROM: 'Test <passcode@a.test>',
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
    const secure = { ...prod, ...mail, APP_ORIGIN: ok, COOKIE_SECURE: 'true' };
    expect(loadSettings(secure).appOrigin).toBe(ok);
  });
});

// D120: production refuses cookies that could ride on plain HTTP.
describe('COOKIE_SECURE in production (D120)', () => {
  const prod = { ...env, NODE_ENV: 'production', APP_ORIGIN: 'https://a.test' };

  it('unset or false stops the start; true passes', () => {
    expect(() => loadSettings(prod)).toThrow(/COOKIE_SECURE/);
    const off = { ...prod, COOKIE_SECURE: 'false' };
    expect(() => loadSettings(off)).toThrow(/COOKIE_SECURE/);
    const on = { ...prod, ...mail, COOKIE_SECURE: 'true' };
    expect(loadSettings(on).secureCookies).toBe(true);
  });
});

// D119, WB-112: which proxies to believe in X-Forwarded-For.
describe('TRUST_PROXY_HOPS (D119, WB-112)', () => {
  it("unset: 0 in dev, Render's ranges in production", () => {
    expect(loadSettings(env).trustProxy).toBe(0);
    const prod = {
      ...env,
      ...mail,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://a.test',
      COOKIE_SECURE: 'true',
    };
    expect(loadSettings(prod).trustProxy).toBe('render');
  });

  it('a whole number 0-3 passes; anything else stops the start', () => {
    expect(loadSettings({ ...env, TRUST_PROXY_HOPS: '2' }).trustProxy).toBe(
      2,
    );
    // `true` would believe every address a caller writes (Card 4).
    for (const bad of ['true', '-1', '1.5', '4', 'one']) {
      expect(() => loadSettings({ ...env, TRUST_PROXY_HOPS: bad })).toThrow(
        /TRUST_PROXY_HOPS/,
      );
    }
  });
});

// D112: the Resend mailer's two settings; none = Ethereal (dev only).
describe('RESEND_API_KEY and MAIL_FROM (D112)', () => {
  it('none in dev: no mail settings, so Ethereal', () => {
    expect(loadSettings(env).mail).toBeUndefined();
  });

  it('both: Resend; one alone or a bad value stops the start', () => {
    expect(loadSettings({ ...env, ...mail }).mail).toEqual({
      apiKey: mail.RESEND_API_KEY,
      from: mail.MAIL_FROM,
    });
    const { RESEND_API_KEY: key, MAIL_FROM: from } = mail;
    expect(() => loadSettings({ ...env, RESEND_API_KEY: key })).toThrow(
      /MAIL_FROM/,
    );
    expect(() => loadSettings({ ...env, MAIL_FROM: from })).toThrow(
      /RESEND_API_KEY/,
    );
    // A key from another service, or a sender with no address.
    const wrongKey = { ...env, ...mail, RESEND_API_KEY: 'sk_live_abc' };
    expect(() => loadSettings(wrongKey)).toThrow(/RESEND_API_KEY/);
    const noAddress = { ...env, ...mail, MAIL_FROM: 'Web Banking' };
    expect(() => loadSettings(noAddress)).toThrow(/MAIL_FROM/);
  });

  it('production needs them: Render blocks the SMTP Ethereal uses', () => {
    const prod = {
      ...env,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://a.test',
      COOKIE_SECURE: 'true',
    };
    expect(() => loadSettings(prod)).toThrow(/RESEND_API_KEY/);
  });
});
