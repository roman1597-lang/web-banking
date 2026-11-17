// Helpers for tests that start logged in (refresh, logout, account).
import request = require('supertest');
import { expect } from '@jest/globals';
import { setCookieLines, validBody, verifiedApp } from './helpers';

/** The value of cookie `name` in a response's Set-Cookie lines ('' if absent). */
export function cookieValue(res: request.Response, name: string): string {
  const line = setCookieLines(res).find((c) => c.startsWith(`${name}=`)) ?? '';
  return line.slice(name.length + 1).split(';')[0] ?? '';
}

/** A verified account, logged in: the app, its fakes and both cookie values. */
export async function loggedIn() {
  const built = await verifiedApp();
  const login = await request(built.app).post('/api/auth/login').send({ email: validBody.email, password: validBody.password });
  expect(login.status).toBe(200);
  return { ...built, access: cookieValue(login, 'access_token'), refresh: cookieValue(login, 'refresh_token') };
}
