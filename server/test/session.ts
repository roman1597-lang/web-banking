// Helpers for tests that start logged in (refresh, logout, account).
// `import request = require(...)` = CommonJS import (see helpers.ts).
import request = require('supertest');
// `expect` = Jest's check function.
import { expect } from '@jest/globals';
// Two helpers from helpers.ts, reused here.
import type { ChatModel } from '../src/app';
import { setCookieLines, validBody, verifiedApp } from './helpers';

/**
 * The value of cookie `name` in a response's Set-Cookie lines ('' if absent).
 */
// Finds the line that starts with `name=` and returns just the value.
export function cookieValue(res: request.Response, name: string): string {
  // `.find(...)` returns the first matching line, or undefined.
  // `?? ''` uses an empty string when nothing matched.
  // Backticks build the text `name=`.
  const line = setCookieLines(res).find((c) => c.startsWith(`${name}=`)) ?? '';
  // `.slice(n)` cuts off the first n characters (the `name=` part).
  // `.split(';')[0]` keeps the text before the first `;` (drops the options).
  return line.slice(name.length + 1).split(';')[0] ?? '';
}

/** A verified account, logged in: the app, its fakes and both cookie values. */
// Builds a verified account, logs in, and returns the app plus both tokens.
export async function loggedIn(chat?: ChatModel) {
  // Start from a verified account.
  const built = await verifiedApp(chat);
  // Send the login request with the sample email and password.
  const login = await request(built.app)
    .post('/api/auth/login')
    .send({ email: validBody.email, password: validBody.password });
  // Stop early if the login failed.
  expect(login.status).toBe(200);
  // Return everything, plus the two cookie values (`access`, `refresh`).
  return {
    ...built,
    access: cookieValue(login, 'access_token'),
    refresh: cookieValue(login, 'refresh_token'),
  };
}
