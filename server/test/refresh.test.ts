// POST /api/auth/refresh (spec `refreshLogin`, row 6a; D32, D95): one
// success and one test per way the refresh cookie can be bad.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import { expectError, setCookieLines, validBody, verifiedApp } from './helpers';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/** The value of cookie `name` in a response's Set-Cookie lines. */
function cookieValue(res: request.Response, name: string): string {
  const line = setCookieLines(res).find((c) => c.startsWith(`${name}=`)) ?? '';
  return line.slice(name.length + 1).split(';')[0] ?? '';
}

async function loggedIn() {
  const built = await verifiedApp();
  const login = await request(built.app).post('/api/auth/login').send({ email: validBody.email, password: validBody.password });
  expect(login.status).toBe(200);
  return { ...built, refresh: cookieValue(login, 'refresh_token') };
}

function postRefresh(app: Express, refresh?: string) {
  const req = request(app).post('/api/auth/refresh');
  return refresh === undefined ? req : req.set('Cookie', `refresh_token=${refresh}`);
}

describe('POST /api/auth/refresh', () => {
  it('204 with no body; sets a new access cookie and a new refresh cookie (rotation)', async () => {
    const { app, refresh } = await loggedIn();
    const res = await postRefresh(app, refresh);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(cookieValue(res, 'access_token')).not.toBe('');
    const next = cookieValue(res, 'refresh_token');
    expect(next).not.toBe('');
    expect(next).not.toBe(refresh);
  });

  it('401 INVALID_REFRESH with no refresh cookie', async () => {
    const { app } = await loggedIn();
    expectError(await postRefresh(app), 401, 'INVALID_REFRESH');
  });

  it('401 when the same refresh token is used twice (D32: each works once)', async () => {
    const { app, refresh } = await loggedIn();
    expect((await postRefresh(app, refresh)).status).toBe(204);
    const again = await postRefresh(app, refresh);
    expectError(again, 401, 'INVALID_REFRESH');
    expect(setCookieLines(again)).toEqual([]);
  });

  it('401 when the refresh token is older than 7 days', async () => {
    const { app, clock, refresh } = await loggedIn();
    clock.advance(SEVEN_DAYS_MS + 1);
    expectError(await postRefresh(app, refresh), 401, 'INVALID_REFRESH');
  });
});
