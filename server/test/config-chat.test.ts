// The chatbot's settings (D143): all optional, in production too. A missing
// or malformed one turns its own feature off, never the bank, and the
// start-up log says what is off without showing a value.

import { describe, expect, it } from '@jest/globals';
import { loadSettings } from '../src/config';

// Production settings that pass every other check, with no chat setting.
const prod = {
  NODE_ENV: 'production',
  PASSCODE_KEY: 'test-only-passcode-key-0123456789-abcdefghijklmnop',
  JWT_SECRET: 'test-only-jwt-secret-9876543210-ZYXWVUTSRQPONMLKJIHG',
  MONGODB_URI: 'mongodb://127.0.0.1:1/never-used',
  APP_ORIGIN: 'https://a.test',
  COOKIE_SECURE: 'true',
  RESEND_API_KEY: 're_test_only_not_a_key',
  MAIL_FROM: 'Test <passcode@a.test>',
};
// Throwaway values, built from parts so no secret scan takes them for keys.
const chatKey = ['sk', 'ant', 'test-only'].join('-');
const pair = {
  LANGFUSE_PUBLIC_KEY: 'test-only-public',
  LANGFUSE_SECRET_KEY: 'test-only-secret',
};

describe('CHAT_ANTHROPIC_API_KEY (D143)', () => {
  it('unset or empty in production: the server starts, chat is off', () => {
    for (const env of [prod, { ...prod, CHAT_ANTHROPIC_API_KEY: '' }]) {
      const settings = loadSettings(env);
      expect(settings.chatKey).toBeUndefined();
      expect(settings.off.join('\n')).toMatch(
        /Chat is off.*CHAT_ANTHROPIC_API_KEY/,
      );
    }
  });

  it('set: passed on, and nothing says chat is off', () => {
    const settings = loadSettings({ ...prod, CHAT_ANTHROPIC_API_KEY: chatKey });
    expect(settings.chatKey).toBe(chatKey);
    expect(settings.off.join('\n')).not.toMatch(/Chat is off/);
  });

  it('a malformed key turns chat off, its value not in the log', () => {
    // Another service's key, and a key pasted with its line break.
    for (const bad of ['re_not_a_claude_key', `${chatKey}\n`]) {
      const settings = loadSettings({ ...prod, CHAT_ANTHROPIC_API_KEY: bad });
      expect(settings.chatKey).toBeUndefined();
      expect(settings.off.join('\n')).toMatch(/Chat is off.*sk-ant-/);
      expect(settings.off.join('\n')).not.toContain(bad.trim());
    }
  });

  it('ANTHROPIC_API_KEY, the name other tools read, is ignored', () => {
    const settings = loadSettings({ ...prod, ANTHROPIC_API_KEY: chatKey });
    expect(settings.chatKey).toBeUndefined();
  });
});

describe('LANGFUSE_ settings (D143, D146)', () => {
  it('none: tracing is off', () => {
    const settings = loadSettings(prod);
    expect(settings.tracing).toBeUndefined();
    expect(settings.off.join('\n')).toMatch(/Tracing is off/);
  });

  it('both keys: tracing on the EU host, or on the one that is set', () => {
    const settings = loadSettings({ ...prod, ...pair });
    expect(settings.tracing).toEqual({
      publicKey: 'test-only-public',
      secretKey: 'test-only-secret',
      baseUrl: 'https://cloud.langfuse.com',
    });
    expect(settings.off.join('\n')).not.toMatch(/Tracing is off/);
    const url = 'https://traces.bank.test';
    const own = { ...prod, ...pair, LANGFUSE_BASE_URL: url };
    expect(loadSettings(own).tracing?.baseUrl).toBe(url);
  });

  it('half a pair turns tracing off; the log names the missing key', () => {
    for (const missing of Object.keys(pair) as (keyof typeof pair)[]) {
      const settings = loadSettings({ ...prod, ...pair, [missing]: '' });
      expect(settings.tracing).toBeUndefined();
      expect(settings.off.join('\n')).toMatch(
        new RegExp(`Tracing is off.*${missing}`),
      );
      expect(settings.off.join('\n')).not.toContain('test-only');
    }
  });

  it('a host that is not an https origin turns tracing off', () => {
    // Traces hold chat text: http would send it, and the key, unencrypted.
    for (const bad of ['http://cloud.langfuse.com', 'cloud.langfuse.com']) {
      const env = { ...prod, ...pair, LANGFUSE_BASE_URL: bad };
      expect(loadSettings(env).tracing).toBeUndefined();
      expect(loadSettings(env).off.join('\n')).toMatch(
        /Tracing is off.*LANGFUSE_BASE_URL/,
      );
    }
  });
});
