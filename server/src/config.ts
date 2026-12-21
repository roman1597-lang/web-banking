// Settings the app needs from outside (D70): the server reads them from
// server/.env; tests pass throwaway values.

// `import` brings names from another file into this one. `{ Email }` is a
// named import (the curly braces pick one export). `from './validation'`
// is the file path, relative to this file (`./` = same folder).
// `Email` is a Zod schema (see validation.ts); here it checks the seed emails.
import { Email } from './validation';
// The chatbot's settings: all optional, so they live apart (D143).
import { loadCalls, type CallSettings } from './config-calls';
import { loadChat, type ChatSettings } from './config-chat';
// `import type` = only the type, erased when compiled.
import type { PasswordCost } from './services/password';

// The settings every part of the app may read. (D-numbers are decisions
// recorded in PROGRESS.md.)
// `export` makes a name usable from other files. `interface` describes the
// shape of an object: which fields it has and their types. It has no code
// of its own; it only exists for the TypeScript checker.
export interface Config {
  // `/** ... */` is a doc comment: editors show it when you hover the name.
  // Each field is `name: type;`: `string` (text) or `boolean` (true/false).
  /** HMAC key for stored passcodes (D89), 32 or more characters. */
  passcodeKey: string;
  /** HS256 secret for access tokens (D94), 32 or more characters. */
  jwtSecret: string;
  /** Mark both login cookies Secure; true once the site runs on HTTPS (D32). */
  secureCookies: boolean;
  /** Argon2 cost for new hashes. Tests only (WB-46); absent = OWASP_COST. */
  passwordCost?: PasswordCost;
  /** The one origin the client runs on (D7), e.g. https://app.example.com:
   * CORS allows it, and a POST from any other origin gets 403. */
  appOrigin: string;
  /** Proxies to believe in X-Forwarded-For (D119): a hop count, or
   * 'render' = Render's and Cloudflare's ranges (WB-112); absent = 0.
   * `?` = optional: test configs may leave it out. */
  trustProxy?: number | 'render';
}

/** True when `text` is exactly an origin as a browser sends it in the
 * Origin header: scheme + lowercase host + port, with no path, no slash and
 * no default port. `new URL(text).origin` rebuilds that form; any other
 * text comes back changed. */
function isExactOrigin(text: string): boolean {
  // `URL.canParse` = would `new URL(text)` succeed? ('*' and
  // 'app.example.com' have no scheme, so they fail here.)
  return URL.canParse(text) && new URL(text).origin === text;
}

// Shape of the optional dev-seed accounts. Three plain text fields.
/** Dev seed users (D98): two verified accounts sharing one password. */
export interface SeedUsers {
  email: string;
  receiverEmail: string;
  password: string;
}

// `extends A, B` = "everything in both, plus these". Only server.ts needs
// the port, the seed and the chat settings, so they are not in Config.
export interface ServerSettings extends Config, ChatSettings {
  // `number` is a JavaScript number; the port is one.
  port: number;
  /** The Atlas connection string (D16): a secret, never logged. */
  mongoUri: string;
  // The `?` makes the field optional: it may be missing entirely.
  seed?: SeedUsers;
  /** Resend's key and sender (D112); absent = Ethereal, dev only. */
  mail?: MailSettings;
  /** Our JaaS account (D203); absent = video calls are off. */
  calls?: CallSettings;
}

/** The Resend mailer's settings (D112). The key is a secret, never logged. */
export interface MailSettings {
  apiKey: string;
  /** The sender, e.g. `RK Ledger <passcode@rk-ledger.dynv6.net>`. */
  from: string;
}

/** Both mail settings or neither; production needs both (D112). */
function loadMail(env: NodeJS.ProcessEnv): MailSettings | undefined {
  const { RESEND_API_KEY: apiKey, MAIL_FROM: from } = env;
  if (!apiKey && !from) {
    // Render's free tier blocks SMTP ports, so Ethereal cannot work there.
    if (env.NODE_ENV === 'production') {
      throw new Error('RESEND_API_KEY and MAIL_FROM are required in production');
    }
    return undefined;
  }
  if (!apiKey || !from) {
    throw new Error('Set both RESEND_API_KEY and MAIL_FROM, or neither');
  }
  // Resend keys start with `re_`: this catches a key pasted from elsewhere.
  if (!apiKey.startsWith('re_')) {
    throw new Error('RESEND_API_KEY must be a Resend key (starts with re_)');
  }
  // An address somewhere in the text: `name@host.tld`, bare or in `<...>`.
  if (!/[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/.test(from)) {
    throw new Error('MAIL_FROM must hold an address: Name <user@domain>');
  }
  return { apiKey, from };
}

/** All three SEED_ settings or none; never in production (D98). */
// `NodeJS.ProcessEnv` = the type of `process.env`: an object whose values
// are `string | undefined`. Returns SeedUsers, or undefined when no seed.
// `function` declares a function. `: SeedUsers | undefined` is its return type.
// No `export`, so only this file can call loadSeed.
function loadSeed(env: NodeJS.ProcessEnv): SeedUsers | undefined {
  // Destructuring with renaming: read env.SEED_EMAIL into a local `email`, etc.
  // `const` makes a variable that cannot be reassigned. `{ A: b }` reads the
  // property A and calls it b in this function.
  const {
    SEED_EMAIL: email,
    SEED_RECEIVER_EMAIL: receiver,
    SEED_PASSWORD: password,
  } = env;
  // None set: no seeding. `!email` is true for undefined or ''.
  // `&&` = "and"; `!` = "not". `return undefined` ends the function early.
  if (!email && !receiver && !password) return undefined;
  // Seed accounts have a known password: refuse them in production.
  // `throw new Error(...)` stops the program with this message. `===` is an
  // exact comparison.
  if (env.NODE_ENV === 'production') {
    throw new Error(
      'SEED_ users are for development only; unset them in production (D98)',
    );
  }
  // Some but not all set: a mistake.
  // `||` = "or": true when any one of the three is missing.
  if (!email || !receiver || !password)
    throw new Error(
      'Set all three SEED_ settings, or none (server/env.example)',
    );
  // `Email.parse` validates and normalizes (trim, lowercase); it throws on a
  // bad address.
  // The returned object literal has the fields that SeedUsers asks for.
  // `password` alone is short for `password: password`.
  return {
    email: Email.parse(email),
    receiverEmail: Email.parse(receiver),
    password,
  };
}

/** Reads and checks the settings; a missing or weak value stops the start. */
// `export function` = a function other files can import. It takes the
// environment and returns a ServerSettings object.
export function loadSettings(env: NodeJS.ProcessEnv): ServerSettings {
  // `?? ''` = use an empty string if the variable is not set.
  // `const` = one value per name. `env.PASSCODE_KEY` reads that variable.
  const passcodeKey = env.PASSCODE_KEY ?? '';
  // A short key is easy to guess, so refuse it. `.length` = number of chars.
  if (passcodeKey.length < 32) {
    throw new Error(
      'PASSCODE_KEY must be 32 or more characters (server/env.example)',
    );
  }
  // Same checks for the JWT key (the secret that signs login tokens).
  const jwtSecret = env.JWT_SECRET ?? '';
  if (jwtSecret.length < 32) {
    throw new Error(
      'JWT_SECRET must be 32 or more characters (server/env.example)',
    );
  }
  // Two different keys: a leak of one must not break the other.
  if (jwtSecret === passcodeKey) {
    throw new Error('JWT_SECRET and PASSCODE_KEY must differ');
  }
  // Environment variables are always strings, so the boolean is spelled out.
  // `'true'` and `'false'` are text here, not booleans.
  const secure = env.COOKIE_SECURE ?? 'false';
  // `!==` = "not equal". Anything other than the two words is rejected.
  if (secure !== 'true' && secure !== 'false') {
    throw new Error('COOKIE_SECURE must be true or false');
  }
  // `Number(...)` converts text to a number (NaN if it is not one).
  // `??` gives 3000 when PORT is not set.
  const port = Number(env.PORT ?? 3000);
  // Valid TCP ports are whole numbers 1-65535. isInteger is false for NaN.
  // `Number.isInteger` checks for a whole number; `||` joins the checks.
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a whole number from 1 to 65535');
  }
  // Only the scheme is checked, and the message never repeats the value:
  // it holds the database password (Watch AI for: a logged string).
  const mongoUri = env.MONGODB_URI ?? '';
  if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
    throw new Error(
      'MONGODB_URI must start with mongodb+srv:// (server/env.example)',
    );
  }
  // Read the optional seed settings (undefined when none are set).
  // First: in production, known seed passwords are the worse mistake.
  const seed = loadSeed(env);
  // D7: unset = the Vite dev server, whose proxy forwards the browser's
  // Origin header unchanged. CORS and the Origin check compare with `===`,
  // so a trailing slash or a capital letter would refuse every request.
  const appOrigin = env.APP_ORIGIN ?? 'http://localhost:5173';
  if (!isExactOrigin(appOrigin)) {
    throw new Error(
      'APP_ORIGIN must be an exact origin, such as https://app.example.com: ' +
        'no path, no trailing slash, a lowercase host (server/env.example)',
    );
  }
  // Production cookies are Secure (HTTPS only), so the app must be https.
  // `startsWith` is safe here: the check above made it a whole origin.
  const production = env.NODE_ENV === 'production';
  if (production && !appOrigin.startsWith('https://')) {
    throw new Error('APP_ORIGIN must be an https:// origin in production');
  }
  // D120: production runs on HTTPS only, so a cookie without Secure is a
  // mistake there, never a choice (WB-43). Refuse to start.
  if (production && secure !== 'true') {
    throw new Error('COOKIE_SECURE must be true in production');
  }
  // D119, WB-112: unset = 'render' in production (trust Render's and
  // Cloudflare's proxies by range: a hop count fits only one path), 0 on a
  // laptop. A set count wins, e.g. 1 for one local proxy. `true` is refused
  // on purpose: it believes the left-most address, which the caller writes.
  // `/^[0-3]$/` = one digit, 0 to 3.
  const hops = env.TRUST_PROXY_HOPS;
  if (hops !== undefined && !/^[0-3]$/.test(hops)) {
    throw new Error('TRUST_PROXY_HOPS must be a whole number from 0 to 3');
  }
  const trustProxy =
    hops !== undefined ? Number(hops) : production ? 'render' : 0;
  // D112: checked last, so the errors above still come first.
  const mail = loadMail(env);
  // Both optional; each lists what is off, for the start-up log.
  const chat = loadChat(env);
  const { calls, off } = loadCalls(env);
  // `secureCookies: secure === 'true'` turns the text into a real boolean.
  // `...(seed ? { seed } : {})` is the spread operator: it copies the fields
  // of the object after it. When there is no seed it spreads `{}` (nothing),
  // so the `seed` key is left out entirely instead of being set to undefined.
  // `? :` is the ternary: "if seed is set, use { seed }, else use {}".
  return {
    passcodeKey,
    jwtSecret,
    secureCookies: secure === 'true',
    appOrigin,
    trustProxy,
    port,
    mongoUri,
    ...(seed ? { seed } : {}),
    ...(mail ? { mail } : {}),
    ...(calls ? { calls } : {}),
    ...chat, // chatKey, tracing and the list of what is off
    off: [...chat.off, ...off],
  };
}
