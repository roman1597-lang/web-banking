// The signed pass for one call (D204, D206), checked as JaaS checks it:
// with the public key only. Claim names: developer.8x8.com/jaas/docs,
// "API keys JWT".

import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from '@jest/globals';
import { decodeProtectedHeader, jwtVerify } from 'jose';
import { signCallToken } from '../src/services/call-token';

// A throwaway key pair made for this run.
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const appId = 'vpaas-magic-cookie-0123abcd';
const calls = { appId, keyId: `${appId}/4f4910`, privateKey };
// A room's name is lowercase hex: Jitsi lowercases every name.
const ROOM = 'ab12'.repeat(8);
const NOW = new Date('2100-01-01T12:00:00.000Z');
const nowS = NOW.getTime() / 1000;

/** Checks `token` at `seconds` after NOW; rejects as JaaS would. */
const check = (token: string, seconds = 0) =>
  jwtVerify(token, publicKey, {
    algorithms: ['RS256'],
    audience: 'jitsi',
    issuer: 'chat',
    currentDate: new Date(NOW.getTime() + seconds * 1000),
  });

describe('the call token', () => {
  it('opens one room, signed with the key JaaS knows', async () => {
    const token = await signCallToken(calls, ROOM, 'customer', NOW);
    expect(decodeProtectedHeader(token)).toEqual({
      alg: 'RS256',
      kid: calls.keyId,
      typ: 'JWT',
    });
    const { payload } = await check(token);
    expect(payload.sub).toBe(appId);
    expect(payload.room).toBe(ROOM);
  });

  it('refuses to sign for a name that is no single room', async () => {
    // '*' would open every room of our account.
    for (const bad of ['*', '', `${ROOM}.*`, ROOM.toUpperCase(), 'ab12']) {
      await expect(signCallToken(calls, bad, 'customer', NOW)).rejects.toThrow(
        'signCallToken: not a room name',
      );
    }
  });

  it('lasts 10 minutes (D204)', async () => {
    const token = await signCallToken(calls, ROOM, 'customer', NOW);
    expect((await check(token, 599)).payload.exp).toBe(nowS + 600);
    await expect(check(token, 600)).rejects.toThrow(/exp/);
    // From 10 s before our clock's now, for a clock at 8x8 that is behind.
    await check(token, -10);
    await expect(check(token, -11)).rejects.toThrow(/nbf/);
  });

  it('holds a label and a random id, nothing about the person (D206)', async () => {
    const ids = new Set<unknown>();
    // Only support is moderator (D208), so a customer can't mute or remove
    // them. JaaS wants the words "true" and "false", not a boolean.
    for (const [party, name, moderator] of [
      ['customer', 'Customer', 'false'],
      ['support', 'Support', 'true'],
      ['support', 'Support', 'true'], // again: a new id all the same
    ] as const) {
      const token = await signCallToken(calls, ROOM, party, NOW);
      const { payload } = await check(token);
      // Exactly these claims: a new one fails here, an email included.
      expect(payload).toEqual({
        aud: 'jitsi',
        iss: 'chat',
        sub: appId,
        room: ROOM,
        nbf: expect.any(Number),
        exp: expect.any(Number),
        context: {
          user: {
            id: expect.stringMatching(/^[0-9a-f-]{36}$/),
            name,
            moderator,
          },
          features: {
            livestreaming: false,
            recording: false,
            transcription: false,
            'inbound-call': false,
            'outbound-call': false,
            'sip-inbound-call': false,
            'sip-outbound-call': false,
          },
        },
      });
      ids.add((payload.context as { user: { id: string } }).user.id);
    }
    expect(ids.size).toBe(3);
  });
});
