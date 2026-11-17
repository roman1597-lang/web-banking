// POST /api/auth/logout (spec `logOut`, row 3d; D32): one success, one error.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import { expectError, setCookieLines } from './helpers';
import { loggedIn } from './session';

describe('POST /api/auth/logout', () => {
  it('204: clears both cookies with Max-Age=0, and the refresh token stops working', async () => {
    const { app, refresh } = await loggedIn();
    const res = await request(app).post('/api/auth/logout').set('Cookie', `refresh_token=${refresh}`);
    expect(res.status).toBe(204);
    const cleared = setCookieLines(res);
    expect(cleared.map((c) => c.split('=')[0]).sort()).toEqual(['access_token', 'refresh_token']);
    for (const c of cleared) expect(c).toMatch(/Max-Age=0/);
    expect(cleared.find((c) => c.startsWith('refresh_token='))).toMatch(/Path=\/api\/auth/);
    const after = await request(app).post('/api/auth/refresh').set('Cookie', `refresh_token=${refresh}`);
    expectError(after, 401, 'INVALID_REFRESH');
  });

  it('401 NOT_LOGGED_IN with no refresh cookie', async () => {
    const { app } = await loggedIn();
    expectError(await request(app).post('/api/auth/logout'), 401, 'NOT_LOGGED_IN');
  });
});
