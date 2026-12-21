// The signed pass for one call (D204, D206). JaaS holds our public key
// only: it can check a token and never make one. Claims: 8x8's "API keys
// JWT" page (developer.8x8.com/jaas/docs/api-keys-jwt).

import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import type { CallSettings } from '../config-calls';

const TOKEN_LIFETIME_S = 10 * 60; // D204
// Our clock may run a little ahead of 8x8's: without this, a new token
// could be refused as "not valid yet".
const CLOCK_SLACK_S = 10;

// What the call screen shows (D206): a role, no name or email. A token is
// signed, not encrypted: whoever holds it can read it. Only support is
// moderator (D208), so a customer can't mute or remove them. 8x8 takes the
// words "true" and "false". The page knows support by this name (D210).
const PARTY = {
  customer: { name: 'Customer', moderator: 'false' },
  support: { name: 'Support', moderator: 'true' },
} as const;

/** A token that lets `party` into `room`, and into no other room. */
export async function signCallToken(
  calls: Pick<CallSettings, 'appId' | 'keyId' | 'privateKey'>,
  room: string,
  party: keyof typeof PARTY,
  now: Date,
): Promise<string> {
  // Checked here too, whoever made the name: `*` would open every room of
  // our account. The message leaves the name out: a room is a secret.
  if (!/^[0-9a-f]{32,64}$/.test(room)) {
    throw new Error('signCallToken: not a room name');
  }
  // JWT times are whole seconds.
  const nowS = Math.floor(now.getTime() / 1000);
  return new SignJWT({
    room,
    context: {
      user: {
        // New for each token, so no token links two calls. (JaaS still
        // knows a browser, by an id it keeps there to count users.)
        id: randomUUID(),
        ...PARTY[party],
      },
      // Off: we don't offer them, and a call must not be recorded.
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
  })
    .setProtectedHeader({ alg: 'RS256', kid: calls.keyId, typ: 'JWT' })
    .setAudience('jitsi') // this and the issuer are fixed by 8x8
    .setIssuer('chat')
    .setSubject(calls.appId)
    .setNotBefore(nowS - CLOCK_SLACK_S)
    .setExpirationTime(nowS + TOKEN_LIFETIME_S)
    .sign(calls.privateKey);
}
