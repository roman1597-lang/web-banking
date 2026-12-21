// The video call settings (D203): all optional, in production too. A
// missing or malformed one turns calls off, never the bank, and the
// start-up log names the setting without showing its value.

import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from '@jest/globals';
import { loadSettings } from '../src/config';
import { loadCalls } from '../src/config-calls';

// A throwaway key pair made for this run, never a real one.
const pem = (bits: number) =>
  generateKeyPairSync('rsa', { modulusLength: bits })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();
const key = pem(2048);
const env = {
  CALL_MAIL_TO: 'me@example.com',
  JAAS_APP_ID: 'vpaas-magic-cookie-0123abcd',
  JAAS_KEY_ID: 'vpaas-magic-cookie-0123abcd/4f4910',
  JAAS_PRIVATE_KEY: key,
};

describe('JAAS_ settings (D203)', () => {
  it('all three: calls are on, and nothing says they are off', () => {
    // The second form: line breaks written as \n, for a one-line setting.
    for (const text of [key, key.replaceAll('\n', '\\n')]) {
      const { calls, off } = loadCalls({ ...env, JAAS_PRIVATE_KEY: text });
      expect(calls).toMatchObject({
        appId: env.JAAS_APP_ID,
        keyId: env.JAAS_KEY_ID,
      });
      expect(calls?.privateKey.asymmetricKeyType).toBe('rsa');
      expect(off).toEqual([]);
    }
  });

  it("the server's settings carry them, and the log line when off", () => {
    const rest = {
      PASSCODE_KEY: 'test-only-passcode-key-0123456789-abcdefghijklmnop',
      JWT_SECRET: 'test-only-jwt-secret-9876543210-ZYXWVUTSRQPONMLKJIHG',
      MONGODB_URI: 'mongodb://127.0.0.1:1/never-used',
    };
    const on = loadSettings({ ...rest, ...env });
    expect(on.calls?.appId).toBe(env.JAAS_APP_ID);
    expect(on.off.join('\n')).not.toMatch(/Calls are off/);
    const off = loadSettings(rest);
    expect(off.calls).toBeUndefined();
    // Beside the chat's own line, which must stay.
    expect(off.off.join('\n')).toMatch(/Chat is off[^]*Calls are off/);
  });

  it('CALL_MAIL_TO: who is mailed; without it calls stay on', () => {
    const to = 'me@example.com';
    expect(loadCalls({ ...env, CALL_MAIL_TO: ` ${to} ` }).calls?.mailTo).toBe(
      to,
    );
    for (const bad of [undefined, '', 'not-an-address']) {
      const { calls, off } = loadCalls({ ...env, CALL_MAIL_TO: bad });
      expect(calls?.appId).toBe(env.JAAS_APP_ID);
      expect(calls?.mailTo).toBeUndefined();
      expect(off.join('\n')).toMatch(/Demo call mails are off.*CALL_MAIL_TO/);
      expect(off.join('\n')).not.toContain('not-an-address');
    }
  });

  it('one missing turns calls off; the log names it', () => {
    for (const name of Object.keys(env).filter((n) => n !== 'CALL_MAIL_TO')) {
      const { calls, off } = loadCalls({ ...env, [name]: '' });
      expect(calls).toBeUndefined();
      expect(off.join('\n')).toMatch(new RegExp(`Calls are off.*${name}`));
    }
  });

  it('a malformed one turns calls off; its value is not in the log', () => {
    const elliptic = generateKeyPairSync('ec', { namedCurve: 'P-256' })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    const bad = [
      { JAAS_APP_ID: 'my-app' },
      { JAAS_KEY_ID: 'vpaas-magic-cookie-another/4f4910' }, // other account
      { JAAS_KEY_ID: `${env.JAAS_APP_ID}/` }, // no key id
      { JAAS_PRIVATE_KEY: 'not-a-key' },
      { JAAS_PRIVATE_KEY: elliptic }, // RS256 needs an RSA key
      { JAAS_PRIVATE_KEY: pem(1024) }, // RS256 needs 2048 bits or more
    ];
    for (const change of bad) {
      const { calls, off } = loadCalls({ ...env, ...change });
      const [[name, value]] = Object.entries(change) as [[string, string]];
      expect(calls).toBeUndefined();
      expect(off.join('\n')).toMatch(new RegExp(`Calls are off.*${name}`));
      expect(off.join('\n')).not.toContain(value.trim());
    }
  });
});
