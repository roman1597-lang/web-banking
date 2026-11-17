// Shared setup for the server tests (D81). Every test builds a fresh app with
// a fresh in-memory store, a fake mailer, a fake clock and throwaway secrets.
// Later tasks add fields to `Config`: keep that in `testConfig()` only.

import { createHmac } from 'node:crypto';
import request = require('supertest');
import { expect } from '@jest/globals';
import type { Express } from 'express';
import { createApp } from '../src/app';
import type { Deps } from '../src/app';
import type { Clock } from '../src/clock';
import type { Config } from '../src/config';
import type { Mailer } from '../src/mailer';
import { createMemoryStore } from '../src/store/memory';
import type { Store } from '../src/store/store';

export interface SentMail {
  to: string;
  code: string;
}

/** A mailer that records each mail and can be told to fail or to wait. */
export class FakeMailer implements Mailer {
  /** Every mail the "server" sent successfully, in order. */
  readonly sent: SentMail[] = [];
  /** How many times `sendPasscode` was called, failed calls included. */
  calls = 0;

  private failures: Error[] = [];
  private gates: Array<Promise<Error | void>> = [];
  private startWaiters: Array<() => void> = [];

  async sendPasscode(to: string, code: string): Promise<void> {
    this.calls += 1;
    const waiters = this.startWaiters;
    this.startWaiters = [];
    waiters.forEach((resolve) => resolve());

    const gate = this.gates.shift();
    if (gate) {
      const gateFailure = await gate;
      if (gateFailure) {
        throw gateFailure;
      }
    }
    const failure = this.failures.shift();
    if (failure) {
      throw failure;
    }
    this.sent.push({ to, code });
  }

  /** The next send rejects with `error` (and is not recorded). */
  failNextSend(error: Error = new Error('fake mailer failure')): void {
    this.failures.push(error);
  }

  /**
   * The next send waits until the returned function is called, so a test can
   * send a second request while the first is still mid-send.
   */
  holdNextSend(): () => void {
    let release!: () => void;
    this.gates.push(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    return release;
  }

  /**
   * The next send waits; calling the returned function makes it reject with
   * `error` (the mail is not recorded).
   */
  holdNextSendThenFail(error: Error = new Error('fake mailer failure')): () => void {
    let fail!: () => void;
    this.gates.push(
      new Promise<Error>((resolve) => {
        fail = () => resolve(error);
      }),
    );
    return fail;
  }

  /** Resolves when the next `sendPasscode` call starts. */
  nextSendStarted(): Promise<void> {
    return new Promise<void>((resolve) => {
      this.startWaiters.push(resolve);
    });
  }
}

/** A clock whose time the test sets and advances. */
export class FakeClock implements Clock {
  private current: Date;

  constructor(start: Date = new Date('2026-01-01T12:00:00.000Z')) {
    this.current = new Date(start.getTime());
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  set(time: Date): void {
    this.current = new Date(time.getTime());
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

export interface HoldingStore {
  store: Store;
  /**
   * The next `swapAccount` call is held (before it reaches the real store)
   * until `release` is called. `held` resolves when that call arrives. Only
   * one call is held per arming; later calls pass straight through.
   */
  holdNextSwap(): { held: Promise<void>; release: () => void };
}

/** The in-memory store behind a wrapper that can hold one `swapAccount` call. */
export function createHoldingStore(): HoldingStore {
  const inner = createMemoryStore();
  const pending: Array<{ arrived: () => void; gate: Promise<void> }> = [];
  const store: Store = {
    getAccount: (email) => inner.getAccount(email),
    swapAccount: async (email, expected, next) => {
      const hold = pending.shift();
      if (hold) {
        hold.arrived();
        await hold.gate;
      }
      return inner.swapAccount(email, expected, next);
    },
    putRefreshToken: (token) => inner.putRefreshToken(token),
  };
  return {
    store,
    holdNextSwap() {
      let arrived!: () => void;
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        arrived = resolve;
      });
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      pending.push({ arrived, gate });
      return { held, release };
    },
  };
}

/** Throwaway secrets (D70). Never a real key. */
export const TEST_PASSCODE_KEY = 'test-only-passcode-key-0123456789-abcdefghijklmnop';
/** HS256 secret (D94): 32+ characters, never equal to the passcode key. */
export const TEST_JWT_SECRET = 'test-only-jwt-secret-9876543210-ZYXWVUTSRQPONMLKJIHG';

/**
 * Throwaway config (D70). Never real keys; add new Config fields here.
 * `secureCookies` is false unless a test asks (e.g. `testConfig({ secureCookies: true })`).
 */
export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    passcodeKey: TEST_PASSCODE_KEY,
    jwtSecret: TEST_JWT_SECRET,
    secureCookies: false,
    ...overrides,
  };
}

export interface TestApp {
  app: Express;
  mailer: FakeMailer;
  clock: FakeClock;
}

export function buildApp(overrides: Partial<Deps> = {}): TestApp {
  const mailer = new FakeMailer();
  const clock = new FakeClock();
  const deps: Deps = {
    store: createMemoryStore(),
    mailer,
    clock,
    config: testConfig(),
    ...overrides,
  };
  return { app: createApp(deps), mailer, clock };
}

export const SIGNUP_PATH = '/api/auth/signup';

export const validBody = {
  email: 'dana@example.com',
  password: 'correct horse battery',
  phone: '+972501234567',
};

/** POST /api/auth/signup with a JSON body; `headers` are extra request headers. */
export function postSignUp(
  app: Express,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return request(app).post(SIGNUP_PATH).set(headers).send(body as object);
}

/** POST /api/auth/signup with a raw string body sent as JSON. */
export function postSignUpRaw(app: Express, raw: string) {
  return request(app)
    .post(SIGNUP_PATH)
    .set('Content-Type', 'application/json')
    .send(raw);
}

// ---------------------------------------------------------------------------
// Verify and resend (D61, D62, D93)
// ---------------------------------------------------------------------------

export const VERIFY_PATH = '/api/auth/verify';
export const RESEND_PATH = '/api/auth/passcode/resend';

/** POST /api/auth/verify with a JSON body; `headers` are extra request headers. */
export function postVerify(
  app: Express,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return request(app).post(VERIFY_PATH).set(headers).send(body as object);
}

/** POST /api/auth/verify with a raw string body sent as JSON. */
export function postVerifyRaw(app: Express, raw: string) {
  return request(app).post(VERIFY_PATH).set('Content-Type', 'application/json').send(raw);
}

/** POST /api/auth/passcode/resend with a JSON body. */
export function postResend(
  app: Express,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return request(app).post(RESEND_PATH).set(headers).send(body as object);
}

/** POST /api/auth/passcode/resend with a raw string body sent as JSON. */
export function postResendRaw(app: Express, raw: string) {
  return request(app).post(RESEND_PATH).set('Content-Type', 'application/json').send(raw);
}

/** A verify body for the sign-up in `validBody`; `overrides` replace fields. */
export function verifyBody(passcode: string, overrides: Record<string, unknown> = {}) {
  return {
    email: validBody.email,
    passcode,
    password: validBody.password,
    ...overrides,
  };
}

/** A 6-digit code that is not `code` (offsets 1..999999 give distinct codes). */
export function wrongCode(code: string, offset = 1): string {
  return String((Number(code) + offset) % 1_000_000).padStart(6, '0');
}

/** Sign up (201 or 200), and return the code in the mail that was just sent. */
export async function signUpForCode(
  app: Express,
  mailer: FakeMailer,
  body: Record<string, unknown> = validBody,
): Promise<string> {
  const before = mailer.sent.length;
  const res = await postSignUp(app, body);
  expect([200, 201]).toContain(res.status);
  expect(mailer.sent).toHaveLength(before + 1);
  return (mailer.sent[before] as SentMail).code;
}

/** POST resend, expect 204 and one new mail; return its code. */
export async function resendForCode(
  app: Express,
  mailer: FakeMailer,
  email: string = validBody.email,
): Promise<string> {
  const before = mailer.sent.length;
  const res = await postResend(app, { email });
  expect(res.status).toBe(204);
  expect(mailer.sent).toHaveLength(before + 1);
  return (mailer.sent[before] as SentMail).code;
}

/**
 * Wait 60 s and resend until the new code differs from `oldCode` (a random
 * code can repeat once in a million). Returns the new code.
 */
export async function resendForNewCode(
  app: Express,
  mailer: FakeMailer,
  clock: FakeClock,
  oldCode: string,
  email: string = validBody.email,
): Promise<string> {
  for (let i = 0; i < 5; i += 1) {
    clock.advance(60_000);
    const code = await resendForCode(app, mailer, email);
    if (code !== oldCode) {
      return code;
    }
  }
  throw new Error('five resends in a row sent the same code');
}

/** Wait 60 s and sign up again until the new code differs from `oldCode`. */
export async function signUpAgainForNewCode(
  app: Express,
  mailer: FakeMailer,
  clock: FakeClock,
  oldCode: string,
  body: Record<string, unknown> = validBody,
): Promise<string> {
  for (let i = 0; i < 5; i += 1) {
    clock.advance(60_000);
    const code = await signUpForCode(app, mailer, body);
    if (code !== oldCode) {
      return code;
    }
  }
  throw new Error('five sign-ups in a row sent the same code');
}

/** A fresh app with `validBody` signed up; returns the app, fakes and the code. */
export async function signedUpApp(overrides: Partial<Deps> = {}) {
  const built = buildApp(overrides);
  const code = await signUpForCode(built.app, built.mailer);
  return { ...built, code };
}

/** A fresh app with `validBody` signed up and verified (a verified account). */
export async function verifiedApp(overrides: Partial<Deps> = {}) {
  const built = await signedUpApp(overrides);
  const res = await postVerify(built.app, verifyBody(built.code));
  expect(res.status).toBe(200);
  return built;
}

// ---------------------------------------------------------------------------
// Response checks
// ---------------------------------------------------------------------------

const ERROR_BODY_KEYS = ['code', 'message', 'details'];

interface ErrorDetail {
  field: string;
  message: string;
}

/** The `Error` schema (D9, D29): `code` and `message`; `details` only with VALIDATION_FAILED. */
export function expectError(res: request.Response, status: number, code: string): void {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/application\/json/);
  const body = res.body as Record<string, unknown>;
  expect(body.code).toBe(code);
  expect(typeof body.message).toBe('string');
  for (const key of Object.keys(body)) {
    expect(ERROR_BODY_KEYS).toContain(key);
  }
  if (code === 'VALIDATION_FAILED') {
    expect(Array.isArray(body.details)).toBe(true);
    for (const item of body.details as ErrorDetail[]) {
      expect(typeof item.field).toBe('string');
      expect(typeof item.message).toBe('string');
    }
  } else {
    expect(body).not.toHaveProperty('details');
  }
}

/** The field names in a VALIDATION_FAILED body's `details`, sorted. */
export function detailFields(res: request.Response): string[] {
  return (res.body.details as ErrorDetail[]).map((d) => d.field).sort();
}

export function expectEmailOnly(res: request.Response, status: number, email: string): void {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/application\/json/);
  expect(res.body).toEqual({ email });
}

/** `Retry-After`: an integer of at least 1 (and at most the 60 s window). */
export function expectRetryAfter(res: request.Response): void {
  const header = res.headers['retry-after'];
  expect(typeof header).toBe('string');
  expect(header).toMatch(/^\d+$/);
  const seconds = Number(header);
  expect(Number.isInteger(seconds)).toBe(true);
  expect(seconds).toBeGreaterThanOrEqual(1);
  expect(seconds).toBeLessThanOrEqual(60);
}

/** No stack trace, file path or internal message in an error response text. */
export function expectNoInternals(res: request.Response, secrets: string[] = []): void {
  const text = res.text;
  for (const secret of secrets) {
    expect(text).not.toContain(secret);
  }
  expect(text).not.toMatch(/"stack"/);
  expect(text).not.toMatch(/\n\s+at\s/);
  expect(text).not.toMatch(/node_modules/);
  expect(text).not.toMatch(/\.[cm]?[jt]s:\d+/);
}

// ---------------------------------------------------------------------------
// Cookies and the access token (D5, D32, D94, D95)
// ---------------------------------------------------------------------------

export interface ParsedCookie {
  name: string;
  value: string;
  /** Attributes, keys lowercased; a flag such as `HttpOnly` has the value ''. */
  attrs: Map<string, string>;
}

/** The raw `Set-Cookie` header lines of a response (empty when there are none). */
export function setCookieLines(res: request.Response): string[] {
  const raw = res.headers['set-cookie'] as unknown;
  if (Array.isArray(raw)) {
    return raw.map(String);
  }
  return typeof raw === 'string' ? [raw] : [];
}

export function parseCookies(res: request.Response): ParsedCookie[] {
  return setCookieLines(res).map((line) => {
    const [first = '', ...rest] = line.split(';').map((part) => part.trim());
    const eq = first.indexOf('=');
    const attrs = new Map<string, string>();
    for (const part of rest) {
      const at = part.indexOf('=');
      if (at === -1) {
        attrs.set(part.toLowerCase(), '');
      } else {
        attrs.set(part.slice(0, at).toLowerCase(), part.slice(at + 1));
      }
    }
    return { name: first.slice(0, eq), value: first.slice(eq + 1), attrs };
  });
}

export function findCookie(res: request.Response, name: string): ParsedCookie | undefined {
  return parseCookies(res).find((cookie) => cookie.name === name);
}

export interface DecodedJwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  /** True when the HS256 signature matches `secret`. */
  signedWith(secret: string): boolean;
}

/**
 * Decode a compact JWT and check an HS256 signature with node:crypto. (jose is
 * ESM-only and Jest here runs CommonJS, so the tests do not import it.)
 */
export function decodeJwt(token: string): DecodedJwt {
  const parts = token.split('.');
  expect(parts).toHaveLength(3);
  const [head = '', body = '', signature = ''] = parts;
  const json = (part: string) =>
    JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
  return {
    header: json(head),
    payload: json(body),
    signedWith(secret: string): boolean {
      const expected = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
      return expected === signature;
    },
  };
}
