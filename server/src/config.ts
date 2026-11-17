// Settings the app needs from outside (D70): the server reads them from
// server/.env; tests pass throwaway values.
export interface Config {
  /** HMAC key for stored passcodes (D89), 32 or more characters. */
  passcodeKey: string;
}

export interface ServerSettings extends Config {
  port: number;
}

/** Reads and checks the settings; a missing or weak value stops the start. */
export function loadSettings(env: NodeJS.ProcessEnv): ServerSettings {
  const passcodeKey = env.PASSCODE_KEY ?? '';
  if (passcodeKey.length < 32) {
    throw new Error('PASSCODE_KEY must be 32 or more characters (server/env.example)');
  }
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a whole number from 1 to 65535');
  }
  return { passcodeKey, port };
}
