// POST /api/auth/logout (spec `logOut`, row 3d; D32): one success, two errors.
// `describe` / `it` / `expect` are Jest's test words (see helpers.ts).
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import { expectError, setCookieLines } from './helpers';
import { loggedIn } from './session';

describe('POST /api/auth/logout', () => {
  it(
    '204: clears both cookies with Max-Age=0, and the ' +
      'refresh token stops working',
    async () => {
      // `refresh` = the refresh cookie value from the logged-in setup.
      const { app, refresh } = await loggedIn();
      // Send logout with the refresh cookie attached.
      const res = await request(app)
        .post('/api/auth/logout')
        .set('Cookie', `refresh_token=${refresh}`);
      expect(res.status).toBe(204);
      // The Set-Cookie lines that clear the cookies.
      const cleared = setCookieLines(res);
      expect(cleared.map((c) => c.split('=')[0]).sort()).toEqual([
        'access_token',
        'refresh_token',
      ]);
      // `Max-Age=0` = the browser should delete the cookie now.
      for (const c of cleared) expect(c).toMatch(/Max-Age=0/);
      // `Path=/api/auth` = the refresh cookie's path must match how it was set.
      expect(cleared.find((c) => c.startsWith('refresh_token='))).toMatch(
        /Path=\/api\/auth/,
      );
      // Using the same refresh token again must now fail (it was revoked).
      const after = await request(app)
        .post('/api/auth/refresh')
        .set('Cookie', `refresh_token=${refresh}`);
      expectError(after, 401, 'INVALID_REFRESH');
    },
  );

  it('401 NOT_LOGGED_IN with no refresh cookie', async () => {
    const { app } = await loggedIn();
    // No Cookie header is sent, so the server has nothing to revoke.
    expectError(
      await request(app).post('/api/auth/logout'),
      401,
      'NOT_LOGGED_IN',
    );
  });

  it('400 VALIDATION_FAILED for a body that is not JSON: nothing is revoked', async () => {
    const { app, refresh } = await loggedIn();
    // WB-126 R15: express.json() refuses a broken body before the route.
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', `refresh_token=${refresh}`)
      .set('Content-Type', 'application/json')
      .send('{');
    expectError(res, 400, 'VALIDATION_FAILED');
    const still = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `refresh_token=${refresh}`);
    expect(still.status).toBe(204);
  });
});
