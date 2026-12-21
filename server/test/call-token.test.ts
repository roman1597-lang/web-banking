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
    const token = await signCallToken(calls, 'room-1', 'sender', NOW);
    expect(decodeProtectedHeader(token)).toEqual({
      alg: 'RS256',
      kid: calls.keyId,
      typ: 'JWT',
    });
    const { payload } = await check(token);
    expect(payload.sub).toBe(appId);
    expect(payload.room).toBe('room-1');
  });

  it('lasts 10 minutes (D204)', async () => {
    const token = await signCallToken(calls, 'room-1', 'sender', NOW);
    expect((await check(token, 599)).payload.exp).toBe(nowS + 600);
    await expect(check(token, 600)).rejects.toThrow(/exp/);
  });

  it('holds a label and a random id, nothing about the person (D206)', async () => {
    const ids = new Set<unknown>();
    for (const [party, name] of [
      ['sender', 'Sender'],
      ['receiver', 'Receiver'],
    ] as const) {
      const token = await signCallToken(calls, 'room-1', party, NOW);
      const { payload } = await check(token);
      // Exactly these claims: a new one fails here, an email included.
      expect(payload).toEqual({
        aud: 'jitsi',
        iss: 'chat',
        sub: appId,
        room: 'room-1',
        nbf: expect.any(Number),
        exp: expect.any(Number),
        context: {
          user: {
            id: expect.stringMatching(/^[0-9a-f-]{36}$/),
            name,
            moderator: 'true',
          },
          features: {
            livestreaming: false,
            recording: false,
            transcription: false,
            'outbound-call': false,
          },
        },
      });
      ids.add((payload.context as { user: { id: string } }).user.id);
    }
    expect(ids.size).toBe(2);
  });
});
