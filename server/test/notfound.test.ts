// An unknown route answers 404 JSON { code: 'NOT_FOUND', message } from the
// one error handler (D96, D9, D29), from docs/openapi.yaml (`Error` codes).

import request = require('supertest');
import { describe, it } from '@jest/globals';
import { buildApp, expectError } from './helpers';

describe('404 NOT_FOUND: an unknown route or method (D96)', () => {
  it('a POST with a body to an unknown route is still 404 (not 400)', async () => {
    const { app } = buildApp();
    const res = await request(app).post('/api/auth/nope').send({ email: 'dana@example.com' });
    expectError(res, 404, 'NOT_FOUND');
  });
});
