// Shared setup for the server tests (D81). Every test builds a fresh app with
// a fresh in-memory store, a fake mailer, a fake clock and throwaway secrets.

import request = require('supertest');
import { expect } from '@jest/globals';
import type { Express } from 'express';
import { createApp } from '../src/app';
import type { Clock } from '../src/clock';
import type { Config } from '../src/config';
import type { Mailer } from '../src/mailer';
import { createMemoryStore } from '../src/store/memory';

export type SentMail = { to: string; code: string };

/** A mailer that records each mail and can be told to fail. */
export class FakeMailer implements Mailer {
  /** Every mail the "server" sent successfully, in order. */
  readonly sent: SentMail[] = [];
  /** How many times `sendPasscode` was called, failed calls included. */
  calls = 0;

  private failures: Error[] = [];

  async sendPasscode(to: string, code: string): Promise<void> {
    this.calls += 1;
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
}

/** A clock whose time the test advances, so time limits run without waiting. */
export class FakeClock implements Clock {
  private current = new Date('2026-01-01T12:00:00.000Z').getTime();

  now(): Date {
    return new Date(this.current);
  }

  advance(ms: number): void {
    this.current += ms;
  }
}

/** Throwaway config (D70). Never real keys; add new Config fields here. */
function testConfig(): Config {
  return {
    passcodeKey: 'test-only-passcode-key-0123456789-abcdefghijklmnop',
    jwtSecret: 'test-only-jwt-secret-9876543210-ZYXWVUTSRQPONMLKJIHG',
    secureCookies: false,
  };
}

export function buildApp() {
  const mailer = new FakeMailer();
  const clock = new FakeClock();
  const store = createMemoryStore();
  const app: Express = createApp({ store, mailer, clock, config: testConfig() });
  return { app, mailer, clock, store };
}

export const validBody = {
  email: 'dana@example.com',
  password: 'correct horse battery',
  phone: '+972501234567',
};

export function postSignUp(app: Express, body: unknown) {
  return request(app).post('/api/auth/signup').send(body as object);
}

export function postVerify(app: Express, body: unknown) {
  return request(app).post('/api/auth/verify').send(body as object);
}

/** POST /api/auth/verify with a raw string body sent as JSON. */
export function postVerifyRaw(app: Express, raw: string) {
  return request(app).post('/api/auth/verify').set('Content-Type', 'application/json').send(raw);
}

export function postResend(app: Express, body: unknown) {
  return request(app).post('/api/auth/passcode/resend').send(body as object);
}

export function verifyBody(passcode: string) {
  return { email: validBody.email, passcode, password: validBody.password };
}

/** A 6-digit code that is not `code` (offsets 1..999999 give distinct codes). */
export function wrongCode(code: string, offset = 1): string {
  return String((Number(code) + offset) % 1_000_000).padStart(6, '0');
}

/** A fresh app with `validBody` signed up; returns the app, fakes and the mailed code. */
export async function signedUpApp() {
  const built = buildApp();
  expect((await postSignUp(built.app, validBody)).status).toBe(201);
  return { ...built, code: (built.mailer.sent[0] as SentMail).code };
}

/** A fresh app with `validBody` signed up and verified (a verified account). */
export async function verifiedApp() {
  const built = await signedUpApp();
  expect((await postVerify(built.app, verifyBody(built.code))).status).toBe(200);
  return built;
}

/** The `Error` schema (D9, D29): `code` and `message`; `details` only with VALIDATION_FAILED. */
export function expectError(res: request.Response, status: number, code: string): void {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(/application\/json/);
  const body = res.body as Record<string, unknown>;
  expect(body.code).toBe(code);
  expect(typeof body.message).toBe('string');
  if (code === 'VALIDATION_FAILED') {
    expect(Array.isArray(body.details)).toBe(true);
  } else {
    expect(Object.keys(body).sort()).toEqual(['code', 'message']);
  }
}

export function detailFields(res: request.Response): string[] {
  return (res.body.details as Array<{ field: string }>).map((d) => d.field).sort();
}

export function expectEmailOnly(res: request.Response, status: number, email: string): void {
  expect(res.status).toBe(status);
  expect(res.body).toEqual({ email });
}

/** `Retry-After`: whole seconds, at least 1 and at most the 60 s window. */
export function expectRetryAfter(res: request.Response): void {
  expect(res.headers['retry-after']).toMatch(/^\d+$/);
  const seconds = Number(res.headers['retry-after']);
  expect(seconds).toBeGreaterThanOrEqual(1);
  expect(seconds).toBeLessThanOrEqual(60);
}

/** The raw `Set-Cookie` header lines of a response (empty when there are none). */
export function setCookieLines(res: request.Response): string[] {
  const raw = res.headers['set-cookie'] as unknown;
  return Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' ? [raw] : [];
}
