// Log out in the app bar (row 3d; docs/design.md). Audit 2026-11-22,
// finding 2: a failed logout must not look like a done one.
// Run once (D109):  npx vitest run --config vitest.pages.config.ts
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Route, useLocation } from 'react-router';
import { AppLayout } from './AppLayout';
import { fakeFetch, renderAt } from '../test-utils';

// D131: the tab's notices socket, as a spy (`vi.hoisted` runs before the
// mock below, which Vitest moves to the top of the file).
const notices = vi.hoisted(() => ({
  online: vi.fn(),
  offline: vi.fn(),
  onReload: vi.fn(() => () => {}),
}));
vi.mock('../auth/Notices', () => ({ useNotices: () => notices }));

afterEach(() => {
  cleanup();
  notices.offline.mockClear();
});

// Shows the notice Login would get in its navigation state.
function LoginProbe() {
  const state = useLocation().state as { notice?: string } | null;
  return <p>LOGIN {state?.notice ?? 'no notice'}</p>;
}

const routes = (
  <>
    <Route
      path="/dashboard"
      element={
        <AppLayout email="sender@example.com">
          <p>PAGE</p>
        </AppLayout>
      }
    />
    <Route path="/login" element={<LoginProbe />} />
  </>
);

const logOut = () => fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

describe('Log out', () => {
  it('204: Login with "You are logged out."', async () => {
    const calls = fakeFetch([{ status: 204 }]);
    renderAt('/dashboard', routes);
    logOut();
    expect(await screen.findByText('LOGIN loggedOut')).toBeTruthy();
    expect(calls[0]?.url).toBe('/api/auth/logout');
    expect(calls[0]?.init.method).toBe('POST');
    expect(notices.offline).toHaveBeenCalledTimes(1); // the socket closed
  });

  it('401 NOT_LOGGED_IN: Login with "You are not logged in."', async () => {
    fakeFetch([
      { status: 401, body: { code: 'NOT_LOGGED_IN', message: 'You are not logged in.' } },
    ]);
    renderAt('/dashboard', routes);
    logOut();
    expect(await screen.findByText('LOGIN notLoggedIn')).toBeTruthy();
  });

  it('500: stays on the page (cookies still valid), banner + Retry', async () => {
    const calls = fakeFetch([
      { status: 500, body: { code: 'INTERNAL_ERROR', message: 'x' } },
      { status: 204 },
    ]);
    renderAt('/dashboard', routes);
    logOut();
    expect(await screen.findByText('Something went wrong on our side.')).toBeTruthy();
    expect(screen.getByText('PAGE')).toBeTruthy();
    expect(screen.queryByText(/^LOGIN/)).toBeNull();
    // Still logged in: the socket stays open (WB audit 2026-11-29).
    expect(notices.offline).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('LOGIN loggedOut')).toBeTruthy();
    expect(calls).toHaveLength(2);
  });
});
