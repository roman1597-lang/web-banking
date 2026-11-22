// An unknown route answers 404 JSON { code: 'NOT_FOUND', message } from the
// one error handler (D96, D9, D29), from docs/openapi.yaml (`Error` codes).

import request = require('supertest');
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from '@jest/globals';
// `buildApp` makes a fresh app; `expectError` checks the error shape.
import { buildApp, expectError } from './helpers';

// Test group: unknown routes.
describe('404 NOT_FOUND: an unknown route or method (D96)', () => {
  it(
    'a POST with a body to an unknown route is still ' + '404 (not 400)',
    async () => {
      const { app } = await buildApp();
      // Post a body to a path that does not exist.
      const res = await request(app)
        .post('/api/auth/nope')
        .send({ email: 'dana@example.com' });
      // The body is valid JSON, yet the answer is 404, not 400: routing
      // comes first.
      expectError(res, 404, 'NOT_FOUND');
    },
  );

  it(
    'D7: with a built client, a GET page URL gets index.html; ' +
      '/api paths and other methods stay JSON 404',
    async () => {
      // A stand-in for client/dist: a temp folder with one index.html.
      const dir = mkdtempSync(join(tmpdir(), 'client-dist-'));
      writeFileSync(join(dir, 'index.html'), '<div id="root"></div>');
      const { app } = await buildApp({ clientDir: dir });
      // React Router owns /dashboard, so the server sends the app's page.
      const page = await request(app).get('/dashboard');
      expect(page.status).toBe(200);
      expect(page.type).toBe('text/html');
      expect(page.text).toContain('id="root"');
      // An unknown API route is still the JSON error (D96).
      expectError(await request(app).get('/api/nope'), 404, 'NOT_FOUND');
      // Only GET serves pages.
      expectError(await request(app).post('/dashboard'), 404, 'NOT_FOUND');
    },
  );
});
