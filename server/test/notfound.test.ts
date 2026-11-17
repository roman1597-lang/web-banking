// An unknown route or method answers 404 JSON { code: 'NOT_FOUND', message }
// from the one error handler (D96, D9, D29), written from docs/openapi.yaml
// (`Error` codes) before the code exists (D41).

import request = require('supertest');
import { describe, it, expect } from '@jest/globals';
import { buildApp, expectError } from './helpers';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

const cases: Array<[Method, string, string]> = [
  ['get', '/api/nope', 'an unknown path under /api'],
  ['post', '/api/auth/nope', 'an unknown path under /api/auth'],
  ['get', '/api/auth/signup', 'a known path (sign-up) with the wrong method GET'],
  ['get', '/api/auth/verify', 'a known path (verify) with the wrong method GET'],
  ['get', '/api/auth/passcode/resend', 'a known path (resend) with the wrong method GET'],
  ['put', '/api/auth/signup', 'a known path (sign-up) with the wrong method PUT'],
  ['delete', '/api/auth/verify', 'a known path (verify) with the wrong method DELETE'],
  ['patch', '/api/auth/passcode/resend', 'a known path (resend) with the wrong method PATCH'],
  ['get', '/nope', 'an unknown path outside /api'],
  ['post', '/nope', 'an unknown path outside /api, POST'],
  ['get', '/api', 'the bare /api'],
];

describe('404 NOT_FOUND: an unknown route or method (D96)', () => {
  for (const [method, path, name] of cases) {
    describe(`${method.toUpperCase()} ${path} (${name})`, () => {
      it('answers 404 NOT_FOUND as JSON with only code and message', async () => {
        const { app } = buildApp();
        const res = await request(app)[method](path);
        expectError(res, 404, 'NOT_FOUND');
        expect(Object.keys(res.body as object).sort()).toEqual(['code', 'message']);
      });

      it('is not HTML, sets no cookie and has no CORS header', async () => {
        const { app } = buildApp();
        const res = await request(app)[method](path).set('Origin', 'https://evil.example');
        expect(res.headers['content-type']).not.toMatch(/html/);
        expect(res.text).not.toMatch(/<html|<!DOCTYPE|Cannot (GET|POST|PUT|PATCH|DELETE)/i);
        expect(res.headers['set-cookie']).toBeUndefined();
        expect(res.headers['access-control-allow-origin']).toBeUndefined();
      });
    });
  }

  it('shows no stack trace or file path', async () => {
    const { app } = buildApp();
    const res = await request(app).get('/api/nope');
    expect(res.text).not.toMatch(/"stack"/);
    expect(res.text).not.toMatch(/\n\s+at\s/);
    expect(res.text).not.toMatch(/node_modules/);
  });

  it('a POST with a body to an unknown route is still 404 (not 400)', async () => {
    const { app } = buildApp();
    const res = await request(app).post('/api/auth/nope').send({ email: 'dana@example.com' });
    expectError(res, 404, 'NOT_FOUND');
  });

  it('a POST with invalid JSON to an unknown route is 404 or 400 only as JSON, never HTML', async () => {
    const { app } = buildApp();
    const res = await request(app)
      .post('/api/auth/nope')
      .set('Content-Type', 'application/json')
      .send('{broken');
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(['NOT_FOUND', 'VALIDATION_FAILED']).toContain((res.body as { code: string }).code);
  });

  it('the known routes still answer as before (a valid sign-up is 201)', async () => {
    const { app } = buildApp();
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'dana@example.com', password: 'correct horse battery', phone: '+972501234567' });
    expect(res.status).toBe(201);
  });
});
