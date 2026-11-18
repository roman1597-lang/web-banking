// Settings the app needs from outside (D70): the server reads them from
// server/.env; tests pass throwaway values.

// `Email` is a Zod schema (see validation.ts); here it checks the seed emails.
import { Email } from './validation';

// The settings every part of the app may read. (D-numbers are decisions
// recorded in PROGRESS.md.)
export interface Config {
  /** HMAC key for stored passcodes (D89), 32 or more characters. */
  passcodeKey: string;
  /** HS256 secret for access tokens (D94), 32 or more characters. */
  jwtSecret: string;
  /** Mark both login cookies Secure; true once the site runs on HTTPS (D32). */
  secureCookies: boolean;
}

/** Dev seed users (D98): two verified accounts sharing one password. */
export interface SeedUsers {
  email: string;
  receiverEmail: string;
  password: string;
}

// `extends Config` = "everything in Config, plus these". Only server.ts needs
// the port and the seed, so they are not in Config.
export interface ServerSettings extends Config {
  port: number;
  // The `?` makes the field optional: it may be missing entirely.
  seed?: SeedUsers;
}

/** All three SEED_ settings or none; never in production (D98). */
// `NodeJS.ProcessEnv` = the type of `process.env`: an object whose values
// are `string | undefined`. Returns SeedUsers, or undefined when no seed.
function loadSeed(env: NodeJS.ProcessEnv): SeedUsers | undefined {
  // Destructuring with renaming: read env.SEED_EMAIL into a local `email`, etc.
  const { SEED_EMAIL: email, SEED_RECEIVER_EMAIL: receiver, SEED_PASSWORD: password } = env;
  // None set: no seeding. `!email` is true for undefined or ''.
  if (!email && !receiver && !password) return undefined;
  // Seed accounts have a known password: refuse them in production.
  if (env.NODE_ENV === 'production') {
    throw new Error('SEED_ users are for development only; unset them in production (D98)');
  }
  // Some but not all set: a mistake.
  if (!email || !receiver || !password) throw new Error('Set all three SEED_ settings, or none (server/env.example)');
  // `Email.parse` validates and normalizes (trim, lowercase); it throws on a
  // bad address.
  return { email: Email.parse(email), receiverEmail: Email.parse(receiver), password };
}

/** Reads and checks the settings; a missing or weak value stops the start. */
export function loadSettings(env: NodeJS.ProcessEnv): ServerSettings {
  // `?? ''` = use an empty string if the variable is not set.
  const passcodeKey = env.PASSCODE_KEY ?? '';
  // A short key is easy to guess, so refuse it. `.length` = number of chars.
  if (passcodeKey.length < 32) {
    throw new Error('PASSCODE_KEY must be 32 or more characters (server/env.example)');
  }
  const jwtSecret = env.JWT_SECRET ?? '';
  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be 32 or more characters (server/env.example)');
  }
  // Two different keys: a leak of one must not break the other.
  if (jwtSecret === passcodeKey) {
    throw new Error('JWT_SECRET and PASSCODE_KEY must differ');
  }
  // Environment variables are always strings, so the boolean is spelled out.
  const secure = env.COOKIE_SECURE ?? 'false';
  if (secure !== 'true' && secure !== 'false') {
    throw new Error('COOKIE_SECURE must be true or false');
  }
  // `Number(...)` converts text to a number (NaN if it is not one).
  const port = Number(env.PORT ?? 3000);
  // Valid TCP ports are whole numbers 1-65535. isInteger is false for NaN.
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a whole number from 1 to 65535');
  }
  const seed = loadSeed(env);
  // `secureCookies: secure === 'true'` turns the text into a real boolean.
  // `...(seed ? { seed } : {})` is the spread operator: it copies the fields
  // of the object after it. When there is no seed it spreads `{}` (nothing),
  // so the `seed` key is left out entirely instead of being set to undefined.
  return { passcodeKey, jwtSecret, secureCookies: secure === 'true', port, ...(seed ? { seed } : {}) };
}
