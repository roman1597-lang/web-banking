// GET /api/health (spec `getHealth`, D121): Render's health check and the
// deployed E2E's wake-up poll (D118). No login; reads nothing.
import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import { buildApp, expectError } from './helpers';

describe('GET /api/health', () => {
  it('200 { status: "ok" } with no cookies', async () => {
    const { app } = await buildApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    // `toEqual` compares the whole object: no extra fields leak out.
    expect(res.body).toEqual({ status: 'ok' });
    // A health answer must never set or clear a login cookie.
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('404 NOT_FOUND for another method on the path (D96)', async () => {
    const { app } = await buildApp();
    expectError(await request(app).post('/api/health'), 404, 'NOT_FOUND');
  });
});
