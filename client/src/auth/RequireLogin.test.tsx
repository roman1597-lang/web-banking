// The login guard: a page behind it asks GET /api/account (the cookie is
// httpOnly, so only the server knows). Run once (D109).
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Route } from 'react-router';
import { RequireLogin, useAccount } from './RequireLogin';
import { Login } from '../pages/Login';
import { fakeFetch, renderAt } from '../test-utils';

afterEach(cleanup);

function Email() {
  return <p>{useAccount().email}</p>;
}

const routes = (
  <>
    <Route path="/login" element={<Login />} />
    <Route
      path="/dashboard"
      element={
        <RequireLogin>
          <Email />
        </RequireLogin>
      }
    />
  </>
);

describe('RequireLogin', () => {
  it('200: shows the page, with the account for it', async () => {
    fakeFetch([
      {
        status: 200,
        body: { email: 'sender@example.com', phone: '+972501234567', balanceAgorot: 0, transactions: [] },
      },
    ]);
    renderAt('/dashboard', routes);
    expect(await screen.findByText('sender@example.com')).toBeTruthy();
  });

  it('logged out (refresh 401): Login with "Log in again."', async () => {
    fakeFetch([
      { status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } },
      { status: 401, body: { code: 'INVALID_REFRESH', message: 'x' } },
      // The one retry after a failed refresh (WB-134): still 401.
      { status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } },
    ]);
    renderAt('/dashboard', routes);
    expect(await screen.findByText('Log in again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
  });
});
