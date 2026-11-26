// Registration, step 1: sign up (rows 1a-1c, 2a; docs/design.md section 1,
// registration.svg boards 1-6). Run once (D109):
//   npx vitest run --config vitest.pages.config.ts
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Route, useLocation, useOutletContext } from 'react-router';
import { type SignupContext, SignUpStep, SignupFlow } from './Registration';
import { fakeFetch, renderAt } from '../test-utils';

afterEach(cleanup);

// Stands in for step 2: shows what step 1 handed over, and where.
function PasscodeProbe() {
  const { password } = useOutletContext<SignupContext>();
  const state: unknown = useLocation().state;
  return (
    <>
      <p>STATE {JSON.stringify(state)}</p>
      <p>MEMORY {password ?? 'none'}</p>
    </>
  );
}

const routes = (
  <>
    <Route path="/signup" element={<SignupFlow />}>
      <Route index element={<SignUpStep />} />
      <Route path="passcode" element={<PasscodeProbe />} />
    </Route>
    <Route path="/login" element={<p>LOGIN</p>} />
  </>
);

const PASSWORD = 'correct horse battery';

function submit(email = 'dana@example.com', phone = '+972501234567') {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: PASSWORD },
  });
  fireEvent.change(screen.getByLabelText('Phone'), { target: { value: phone } });
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
}

const fail = (status: number, code: string, extra: object = {}) => ({
  status,
  body: { code, message: 'server text, never shown', ...extra },
});

describe('Registration, step 1', () => {
  it.each([201, 200])(
    '%i: step 2 gets the email in navigation state, the password only in memory',
    async (status) => {
      const calls = fakeFetch([{ status, body: { email: 'dana@example.com' } }]);
      renderAt('/signup', routes);
      expect(screen.getByText('Step 1 of 2')).toBeTruthy();
      submit();
      expect(await screen.findByText('MEMORY ' + PASSWORD)).toBeTruthy();
      // D107: navigation state survives a reload, so the password stays out.
      const state = screen.getByText(/^STATE/).textContent ?? '';
      expect(state).toContain('dana@example.com');
      expect(state).not.toContain(PASSWORD);
      expect(calls[0]?.url).toBe('/api/auth/signup');
      expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
        email: 'dana@example.com',
        password: PASSWORD,
        phone: '+972501234567',
      });
    },
  );

  it('loading: the fields and the button are disabled', () => {
    vi.stubGlobal('fetch', () => new Promise(() => {})); // never answers
    renderAt('/signup', routes);
    submit();
    const button = screen.getByRole('button', { name: 'Create account' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Phone') as HTMLInputElement).disabled).toBe(true);
  });

  it('400: the banner, and the client text under each named field (D105)', async () => {
    const details = [
      { field: 'password', message: 'Too small: expected string to have >=15' },
      { field: 'phone', message: 'Invalid string' },
    ];
    fakeFetch([fail(400, 'VALIDATION_FAILED', { details })]);
    renderAt('/signup', routes);
    submit('dana@example.com', '0501234567');
    expect(await screen.findByText('Some fields are invalid.')).toBeTruthy();
    expect(screen.getByText('Use 15 to 64 characters.')).toBeTruthy();
    expect(
      screen.getByText('Use the international format, such as +972501234567.'),
    ).toBeTruthy();
    expect(screen.queryByText('Invalid string')).toBeNull();
  });

  it('409 EMAIL_TAKEN: under Email, with "Log in instead"; no banner', async () => {
    fakeFetch([fail(409, 'EMAIL_TAKEN')]);
    renderAt('/signup', routes);
    submit();
    expect(await screen.findByText('This email is already registered.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Log in instead' }));
    expect(await screen.findByText('LOGIN')).toBeTruthy();
  });

  it('422 EMAIL_UNDELIVERABLE (D128): under Email; no banner', async () => {
    fakeFetch([fail(422, 'EMAIL_UNDELIVERABLE')]);
    renderAt('/signup', routes);
    submit();
    expect(
      await screen.findByText("We can't send email to this address. Use another one."),
    ).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('429 RESEND_TOO_SOON: a warning with the wait in seconds', async () => {
    fakeFetch([
      { ...fail(429, 'RESEND_TOO_SOON'), headers: { 'Retry-After': '42' } },
    ]);
    renderAt('/signup', routes);
    submit();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'Wait a minute before asking for a new passcode.',
    );
    expect(alert.textContent).toContain('You can ask again in 42 s.');
  });

  it('500, or no answer at all: the error banner; the form works again', async () => {
    fakeFetch([fail(500, 'INTERNAL_ERROR')]);
    renderAt('/signup', routes);
    submit();
    expect(await screen.findByText('Something went wrong on our side.')).toBeTruthy();
    cleanup();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    renderAt('/signup', routes);
    submit();
    expect(await screen.findByText('Something went wrong on our side.')).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Create account' });
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });
});
