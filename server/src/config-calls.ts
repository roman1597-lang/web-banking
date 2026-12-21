// The video call settings (D203). Like the chat's (config-chat.ts), they
// never stop the start: with one missing or malformed, calls are off and
// the bank runs. An `off` line names a setting, never its value.

import { createPrivateKey, type KeyObject } from 'node:crypto';

/** Our account at JaaS, 8x8's hosted Jitsi. */
export interface CallSettings {
  /** The account's id; public. */
  appId: string;
  /** `<appId>/<key id>`: tells JaaS which public key checks a token. */
  keyId: string;
  /** Signs each token: a secret. A KeyObject does not print its key. */
  privateKey: KeyObject;
}

/** The RSA key in `pem`, or undefined when it is not one RS256 can use. */
function rsaKey(pem: string): KeyObject | undefined {
  try {
    // A one-line setting holds its line breaks as the two characters \n.
    const key = createPrivateKey(pem.replaceAll('\\n', '\n'));
    // RS256 needs an RSA key of 2048 bits or more (RFC 7518, 3.3).
    const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
    return key.asymmetricKeyType === 'rsa' && bits >= 2048 ? key : undefined;
  } catch {
    // Not a key at all. The error is dropped: it could quote the text.
    return undefined;
  }
}

/** Reads the call settings; never throws. */
export function loadCalls(env: NodeJS.ProcessEnv): {
  calls?: CallSettings;
  off: string[];
} {
  const isOff = (why: string) => ({ off: [`Calls are off (503): ${why}`] });
  const {
    JAAS_APP_ID: appId,
    JAAS_KEY_ID: keyId,
    JAAS_PRIVATE_KEY: pem,
  } = env;
  // `!x` is true for undefined and for '' (an empty line in server/.env).
  if (!appId) return isOff('JAAS_APP_ID is not set');
  if (!keyId) return isOff('JAAS_KEY_ID is not set');
  if (!pem) return isOff('JAAS_PRIVATE_KEY is not set');
  if (!/^vpaas-magic-cookie-\w+$/.test(appId)) {
    return isOff('JAAS_APP_ID must start with vpaas-magic-cookie-');
  }
  // `slice` = what follows `<appId>/`: letters and digits, at least one.
  if (
    !keyId.startsWith(`${appId}/`) ||
    !/^\w+$/.test(keyId.slice(appId.length + 1))
  ) {
    return isOff('JAAS_KEY_ID must be JAAS_APP_ID, a slash and the key id');
  }
  const privateKey = rsaKey(pem);
  if (!privateKey) {
    return isOff('JAAS_PRIVATE_KEY must be an RSA key of 2048 bits or more');
  }
  return { calls: { appId, keyId, privateKey }, off: [] };
}
