// Shared setup for the server tests (D81). Every test builds a fresh app with
// a fresh in-memory store, a fake mailer, a fake clock and throwaway secrets.

// `import request = require('supertest')` = the CommonJS way to import a
// module that uses `module.exports` (the project compiles to CommonJS, D87).
// supertest sends fake HTTP requests to the app without a real network port.
import request = require('supertest');
// `expect` = Jest's assertion function: `expect(x).toBe(y)` fails the test
// when x is not y. `@jest/globals` gives it as an explicit import.
import { expect } from '@jest/globals';
// Types only (`import type`): they describe shapes, nothing is loaded.
import type { Express } from 'express';
import { createApp, type ChatModel, type Deps } from '../src/app';
import type { Assistant } from '../src/assistant/run';
import type { Clock } from '../src/clock';
import type { Config } from '../src/config';
import type { CallSettings } from '../src/config-calls';
import type { Mailer } from '../src/mailer';
import type { ScoreSink } from '../src/scores';
import type { CallTopic } from '../src/store/store';
import { createSockets } from '../src/sockets';
import { fileStore } from './mongo';

// A type alias: a name for the shape `{ to, code }`. `export` lets other test
// files use it.
export type SentMail = { to: string; code: string };

/** A mailer that records each mail and can be told to fail. */
// `implements Mailer` = this class must have every method the Mailer shape
// lists. The compiler checks it.
export class FakeMailer implements Mailer {
  /** Every mail the "server" sent successfully, in order. */
  // `readonly` = the array itself is never replaced; its contents can change.
  // `SentMail[]` = an array of { to, code } objects.
  readonly sent: SentMail[] = [];
  /** How many times `sendPasscode` was called, failed calls included. */
  // A plain number field, starting at 0.
  calls = 0;

  // `private` = only this class uses it. A queue of errors to throw next.
  private failures: Error[] = [];

  // Same signature as the real mailer; it records instead of sending.
  async sendPasscode(to: string, code: string): Promise<void> {
    // `+= 1` adds one to the call count.
    this.calls += 1;
    // `.shift()` removes and returns the first queued failure (or undefined).
    const failure = this.failures.shift();
    if (failure) {
      // A queued failure: throw it, so the caller sees a failed send.
      throw failure;
    }
    // Otherwise record the mail, as if it was delivered.
    this.sent.push({ to, code });
  }

  /** Every mailed link to a call (D205), in order. */
  readonly invites: { to: string; topic: CallTopic; link: string }[] = [];

  async sendCallInvite(to: string, topic: CallTopic, link: string): Promise<void> {
    const failure = this.failures.shift();
    if (failure) throw failure;
    this.invites.push({ to, topic, link });
  }

  /** The next send rejects with `error` (and is not recorded). */
  // The default value `new Error(...)` is used when no argument is given.
  failNextSend(error: Error = new Error('fake mailer failure')): void {
    // `.push` adds the error to the end of the queue.
    this.failures.push(error);
  }
}

/** A clock whose time the test advances, so time limits run without waiting. */
// `implements Clock` = must provide `now()`.
export class FakeClock implements Clock {
  // `new Date('...').getTime()` = the fixed start moment in milliseconds.
  // In the far future on purpose: mongod's TTL monitor uses the real
  // clock, so an `expiresAt` in the real past could vanish mid-test.
  private current = new Date('2100-01-01T12:00:00.000Z').getTime();

  // Returns a Date for the fake current time.
  now(): Date {
    return new Date(this.current);
  }

  // Moves the fake time forward by `ms` milliseconds.
  advance(ms: number): void {
    this.current += ms;
  }
}

/** The app's origin in tests (D7): `.test` is a reserved name, never real. */
export const TEST_APP_ORIGIN = 'https://app.bank.test';

/** Throwaway config (D70). Never real keys; add new Config fields here. */
// A `function` that is not exported: only this file uses it.
function testConfig(): Config {
  // Fake keys that are long enough to pass the 32-character rule.
  return {
    passcodeKey: 'test-only-passcode-key-0123456789-abcdefghijklmnop',
    jwtSecret: 'test-only-jwt-secret-9876543210-ZYXWVUTSRQPONMLKJIHG',
    secureCookies: false,
    // WB-46: a light Argon2 cost (1 MiB, 1 pass), so parallel tests stay
    // under Jest's 5 s limit. Production sets none: OWASP's 19 MiB, 2 passes.
    passwordCost: { memoryCost: 1024, timeCost: 1 },
    // D7: the one origin CORS and the Origin check allow.
    appOrigin: TEST_APP_ORIGIN,
  };
}

// Builds one complete test setup: the app plus the fakes the test can inspect.
// No return type: TypeScript infers it from the object returned below.
// `overrides` = config fields a test changes (e.g. `appOrigin`).
// `chat` = a fake model and its rules; absent = chat is off (D143).
// `scores` = where votes' scores go; absent = tracing is off (D160).
// `assistant` = builds POST /chat's assistant on this app's bank; absent =
// it is off and the FAQ bot answers (D177).
// `calls` = our JaaS account; absent = calls are off (D203).
export async function buildApp(
  overrides: Partial<Config> = {},
  chat?: ChatModel,
  scores?: ScoreSink,
  assistant?: (bank: Pick<Deps, 'store' | 'clock' | 'notifier'>) => Assistant,
  calls?: CallSettings,
) {
  // Fresh fakes for every call, so tests do not share state.
  const mailer = new FakeMailer();
  const clock = new FakeClock();
  const { connection, store } = await fileStore();
  // A fresh app = empty collections. `deleteMany`, not a drop, keeps the
  // indexes, so the unique email index is there from the first test.
  await Promise.all(
    Object.values(connection.collections).map((c) => c.deleteMany({})),
  );
  const config = { ...testConfig(), ...overrides };
  // D131: the real Socket.IO server, not listening. Only a socket test
  // attaches it to a server (sockets.test.ts); for the rest it is idle.
  const sockets = createSockets({ config, clock });
  // `: Express` = a type annotation on the variable.
  const app: Express = createApp({
    store,
    mailer,
    clock,
    config,
    notifier: sockets.notifier,
    chat,
    scores,
    assistant: assistant?.({ store, clock, notifier: sockets.notifier }),
    calls,
  });
  // Return the app and the fakes, so the test can check them.
  return { app, mailer, clock, store, sockets };
}

// A valid sign-up body used by many tests. `export const` = shared value.
export const validBody = {
  email: 'dana@example.com',
  password: 'correct horse battery',
  phone: '+972501234567',
};

// Sends a sign-up request to the app. `body: unknown` = any value, so tests
// can also send bad bodies.
export function postSignUp(app: Express, body: unknown) {
  // supertest chain: pick the method and path, then attach the body.
  return request(app)
    .post('/api/auth/signup')
    // `body as object` = a type assertion; `.send` wants an object.
    .send(body as object);
}

// Same idea for the verify endpoint.
export function postVerify(app: Express, body: unknown) {
  return request(app)
    .post('/api/auth/verify')
    .send(body as object);
}

/** POST /api/auth/verify with a raw string body sent as JSON. */
// Sends text as-is (for testing malformed JSON), with the JSON header set.
export function postVerifyRaw(app: Express, raw: string) {
  return request(app)
    .post('/api/auth/verify')
    // `.set(name, value)` sets one HTTP header.
    .set('Content-Type', 'application/json')
    .send(raw);
}

// Same idea for the resend endpoint.
export function postResend(app: Express, body: unknown) {
  return request(app)
    .post('/api/auth/passcode/resend')
    .send(body as object);
}

// The verify body for the valid email and password, with a given code.
// `{ email: validBody.email, ... }` reads the shared sample values.
export function verifyBody(passcode: string) {
  return { email: validBody.email, passcode, password: validBody.password };
}

/**
 * A 6-digit code that is not `code` (offsets 1..999999 give distinct codes).
 */
// `offset = 1` is a default value. `% 1_000_000` wraps the number around
// to stay six digits. `padStart(6, '0')` adds leading zeros.
export function wrongCode(code: string, offset = 1): string {
  return String((Number(code) + offset) % 1_000_000).padStart(6, '0');
}

/**
 * A fresh app with `validBody` signed up; returns the app, fakes and the mailed
 * code.
 */
// Builds an app and signs up one user. `expect(...)` checks the 201 status.
export async function signedUpApp(chat?: ChatModel) {
  const built = await buildApp({}, chat);
  expect((await postSignUp(built.app, validBody)).status).toBe(201);
  // `as SentMail` = tell TypeScript the first sent mail has that shape.
  // `...built` copies the fields; `code` is the passcode from that mail.
  return { ...built, code: (built.mailer.sent[0] as SentMail).code };
}

/** A fresh app with `validBody` signed up and verified (a verified account). */
// Signs up, then verifies the code from the mail; returns the same parts.
export async function verifiedApp(chat?: ChatModel) {
  const built = await signedUpApp(chat);
  expect((await postVerify(built.app, verifyBody(built.code))).status).toBe(
    200,
  );
  return built;
}

/**
 * The `Error` schema (D9, D29): `code` and `message`; `details` only with
 * VALIDATION_FAILED.
 */
// Checks that a reply is an error of the right status and code. `void` = no
// return value; it only asserts.
export function expectError(
  res: request.Response,
  status: number,
  code: string,
): void {
  // Each `expect` line is one check; the test fails on the first mismatch.
  expect(res.status).toBe(status);
  // Errors must be JSON.
  expect(res.headers['content-type']).toMatch(/application\/json/);
  // `Record<string, unknown>` = an object with text keys, any value type.
  const body = res.body as Record<string, unknown>;
  expect(body.code).toBe(code);
  expect(typeof body.message).toBe('string');
  // Only validation errors carry `details`; others must not.
  if (code === 'VALIDATION_FAILED') {
    // `Array.isArray` = true when the value is an array.
    expect(Array.isArray(body.details)).toBe(true);
  } else {
    // `Object.keys(...).sort()` lists the field names in order; they must be
    // exactly code and message.
    expect(Object.keys(body).sort()).toEqual(['code', 'message']);
  }
}

// Returns the list of field names that failed validation, sorted.
export function detailFields(res: request.Response): string[] {
  // `as Array<{ field: string }>` = tell TypeScript the shape of details.
  return (res.body.details as Array<{ field: string }>)
    .map((d) => d.field)
    .sort();
}

// Checks a reply has this status and body `{ email }` exactly.
export function expectEmailOnly(
  res: request.Response,
  status: number,
  email: string,
): void {
  expect(res.status).toBe(status);
  // `toEqual` = deep equality: same keys and values.
  expect(res.body).toEqual({ email });
}

/** `Retry-After`: whole seconds, at least 1 and at most the 60 s window. */
// `toMatch(/^\d+$/)` = the header is only digits. `\d` = a digit.
export function expectRetryAfter(res: request.Response): void {
  expect(res.headers['retry-after']).toMatch(/^\d+$/);
  // `Number(...)` converts the header text to a number.
  const seconds = Number(res.headers['retry-after']);
  expect(seconds).toBeGreaterThanOrEqual(1);
  expect(seconds).toBeLessThanOrEqual(60);
}

/**
 * The raw `Set-Cookie` header lines of a response (empty when there are none).
 */
// Reads the Set-Cookie header. It can be one string, a list, or missing.
export function setCookieLines(res: request.Response): string[] {
  // `as unknown` = we do not yet know its shape; checked below.
  const raw = res.headers['set-cookie'] as unknown;
  // Nested ternary: a list -> copy it as text; one text -> wrap it in a list;
  // anything else -> an empty list.
  return Array.isArray(raw)
    ? raw.map(String)
    : typeof raw === 'string'
      ? [raw]
      : [];
}
