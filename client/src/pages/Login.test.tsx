// Login page (rows 4a-4b, 3d, 6a; docs/design.md, login.svg). Run once:
//   npx vitest run --config vitest.pages.config.ts
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Route } from 'react-router';
import { Login } from './Login';
import { fakeFetch, renderAt } from '../test-utils';

afterEach(cleanup);

const routes = (
  <>
    <Route path="/login" element={<Login />} />
    <Route path="/dashboard" element={<p>DASHBOARD</p>} />
  </>
);

function submit(email: string, password: string) {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: password },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('Login', () => {
  it('200: goes to the dashboard', async () => {
    fakeFetch([{ status: 200, body: {} }]);
    renderAt('/login', routes);
    expect(screen.getByText('New here? Create an account')).toBeTruthy();
    submit('sender@example.com', 'a long enough password');
    expect(await screen.findByText('DASHBOARD')).toBeTruthy();
  });

  it('401 INVALID_CREDENTIALS: one banner, not a field error (E1)', async () => {
    fakeFetch([{ status: 401, body: { code: 'INVALID_CREDENTIALS', message: 'x' } }]);
    renderAt('/login', routes);
    submit('sender@example.com', 'wrong password here');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('The email or password is wrong.');
  });

  it('400: the banner plus the client text under the field (D105)', async () => {
    fakeFetch([
      {
        status: 400,
        body: {
          code: 'VALIDATION_FAILED',
          message: 'x',
          details: [{ field: 'email', message: 'Invalid email address' }],
        },
      },
    ]);
    renderAt('/login', routes);
    submit('sender@', 'a long enough password');
    expect(await screen.findByText('Some fields are invalid.')).toBeTruthy();
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
    expect(screen.queryByText('Invalid email address')).toBeNull();
  });

  it('429: the wait from Retry-After, in minutes', async () => {
    fakeFetch([
      {
        status: 429,
        body: { code: 'TOO_MANY_ATTEMPTS', message: 'x' },
        headers: { 'Retry-After': '540' },
      },
    ]);
    renderAt('/login', routes);
    submit('sender@example.com', 'a long enough password');
    expect(await screen.findByText('Too many failed logins. Try again later.')).toBeTruthy();
    expect(screen.getByText('You can try again in 9 minutes.')).toBeTruthy();
  });

  it('403 EMAIL_NOT_VERIFIED: banner and a link back to sign up', async () => {
    fakeFetch([{ status: 403, body: { code: 'EMAIL_NOT_VERIFIED', message: 'x' } }]);
    renderAt('/login', routes);
    submit('new@example.com', 'a long enough password');
    expect(await screen.findByText('Verify your email first.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign up again' })).toBeTruthy();
  });

  it('the signed-out banners come from the page that sent the user here', () => {
    fakeFetch([]);
    renderAt('/login', routes, { notice: 'loggedOut' });
    expect(screen.getByText('You are logged out.')).toBeTruthy();
    cleanup();
    renderAt('/login', routes, { notice: 'sessionEnded' });
    expect(screen.getByText('Log in again.')).toBeTruthy();
  });
});
