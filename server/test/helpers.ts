// Shared setup for the server tests (D81). Every test builds a fresh app with
// a fresh in-memory store, a fake mailer, a fake clock and throwaway secrets.
// Later tasks add fields to `Config`: keep that in `testConfig()` only.

import request = require('supertest');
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

/** Throwaway secrets (D70). Never a real key; add new Config fields here. */
export function testConfig(): Config {
  return {
    passcodeKey: 'test-only-passcode-key-0123456789-abcdefghijklmnop',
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
