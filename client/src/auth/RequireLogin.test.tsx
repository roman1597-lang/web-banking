// The login guard: a page behind it asks GET /api/account (the cookie is
// httpOnly, so only the server knows). Run once (D109).
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Route } from 'react-router';
import { RequireLogin, useAccount, useSession } from './RequireLogin';
import { Login } from '../pages/Login';
import { fakeFetch, renderAt } from '../test-utils';

afterEach(cleanup);

function Email() {
  return <p>{useAccount().email}</p>;
}

// A background reload, as a notice or a reconnect would start one.
function Reload() {
  return <button onClick={useSession().reload}>Reload</button>;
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
    <Route
      path="/reload"
      element={
        <RequireLogin>
          <Reload />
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

  it('a demo that ended on a reload: Login says the demo ended (WB-126 R11)', async () => {
    fakeFetch([
      {
        status: 200,
        body: { email: 'demo-3f2b8c1e6d4a4f7e@example.com', phone: '+972500000000', balanceAgorot: 0, transactions: [], demo: true },
      },
      { status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } },
      { status: 401, body: { code: 'INVALID_REFRESH', message: 'x' } },
      { status: 401, body: { code: 'NOT_LOGGED_IN', message: 'x' } }, // the one retry
    ]);
    renderAt('/reload', routes);
    fireEvent.click(await screen.findByRole('button', { name: 'Reload' }));
    expect(await screen.findByText('Your demo ended. Try the demo again for a new one.')).toBeTruthy();
    expect(screen.queryByText('Log in again.')).toBeNull();
  });
});
