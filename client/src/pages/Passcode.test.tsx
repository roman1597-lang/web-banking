// Registration, step 2: the passcode (rows 2b-2c, 6b; docs/design.md
// section 1, registration.svg boards 7-15; D107). Run once (D109):
//   npx vitest run --config vitest.pages.config.ts
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Route } from 'react-router';
import { PasscodeStep } from './Passcode';
import { SignUpStep, SignupFlow } from './Registration';
import { type Answer, fakeFetch, renderAt } from '../test-utils';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const routes = (
  <>
    <Route path="/signup" element={<SignupFlow />}>
      <Route index element={<SignUpStep />} />
      <Route path="passcode" element={<PasscodeStep />} />
    </Route>
    <Route path="/dashboard" element={<p>DASHBOARD</p>} />
  </>
);

const EMAIL = 'dana@example.com';
const PASSWORD = 'correct horse battery';
const fail = (status: number, code: string, extra: object = {}): Answer => ({
  status,
  body: { code, message: 'server text, never shown', ...extra },
});
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
// Step 2 as a reload leaves it: the email in navigation state, no password.
const reloaded = (answers: Answer[]) => {
  const calls = fakeFetch(answers);
  renderAt('/signup/passcode', routes, { email: EMAIL });
  return calls;
};
const body = (call?: { init: RequestInit }) => JSON.parse(String(call?.init.body));

describe('Registration, step 2', () => {
  it('from step 1: no Password field; 200 logs in and goes to the dashboard', async () => {
    const calls = fakeFetch([{ status: 201, body: { email: EMAIL } }, { status: 200, body: {} }]);
    renderAt('/signup', routes);
    type('Email', EMAIL);
    type('Password', PASSWORD);
    type('Phone', '+972501234567');
    click('Create account');
    expect(await screen.findByText(`We sent a 6-digit passcode to ${EMAIL}.`)).toBeTruthy();
    expect(screen.queryByLabelText('Password')).toBeNull();
    type('Passcode', '493817');
    click('Verify');
    expect(await screen.findByText('DASHBOARD')).toBeTruthy();
    expect(calls[1]?.url).toBe('/api/auth/verify');
    expect(body(calls[1])).toEqual({ email: EMAIL, passcode: '493817', password: PASSWORD });
  });

  it('D107: after a reload it asks for the password; with no email, back to step 1', async () => {
    const calls = reloaded([{ status: 200, body: {} }]);
    type('Password', PASSWORD);
    type('Passcode', '493817');
    click('Verify');
    expect(await screen.findByText('DASHBOARD')).toBeTruthy();
    expect(body(calls[0])).toEqual({ email: EMAIL, passcode: '493817', password: PASSWORD });
    cleanup();
    renderAt('/signup/passcode', routes); // no navigation state at all
    expect(screen.getByText('Create your account')).toBeTruthy();
  });

  it('400: the banner, and the client text under Passcode (D105)', async () => {
    const details = [{ field: 'passcode', message: 'Invalid string: must match' }];
    reloaded([fail(400, 'VALIDATION_FAILED', { details })]);
    type('Passcode', '4938');
    click('Verify');
    expect(await screen.findByText('Some fields are invalid.')).toBeTruthy();
    expect(screen.getByText('Use the 6-digit passcode from the email.')).toBeTruthy();
  });

  it.each([
    ['INVALID_PASSCODE', 'The passcode is wrong.'],
    ['PASSCODE_EXPIRED', 'The passcode has expired. Ask for a new one.'],
  ])('401 %s: under Passcode, no banner', async (code, text) => {
    reloaded([fail(401, code)]);
    click('Verify');
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Send a new passcode' })).toBeTruthy();
  });

  it('429 TOO_MANY_TRIES: banner, Verify off; a new passcode (204) turns it on', async () => {
    reloaded([fail(429, 'TOO_MANY_TRIES'), { status: 204 }]);
    click('Verify');
    expect(await screen.findByText('Too many wrong tries. Ask for a new passcode.')).toBeTruthy();
    const verify = screen.getByRole('button', { name: 'Verify' }) as HTMLButtonElement;
    expect(verify.disabled).toBe(true);
    click('Send a new passcode');
    expect(
      await screen.findByText('A new passcode was sent, if the account needs one.'),
    ).toBeTruthy();
    expect(verify.disabled).toBe(false);
  });

  it('resend 429 RESEND_TOO_SOON: the button counts down from Retry-After', async () => {
    // Fake only the countdown's clock: React's own timers stay real, so its
    // effects run on time, and Date stands still until the test moves it.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const calls = reloaded([{ ...fail(429, 'RESEND_TOO_SOON'), headers: { 'Retry-After': '42' } }]);
    click('Send a new passcode');
    const wait = await screen.findByRole('button', { name: 'Send a new passcode (42 s)' });
    expect((wait as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Wait a minute before asking for a new passcode.')).toBeTruthy();
    expect(body(calls[0])).toEqual({ email: EMAIL });
    await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1)); // interval set
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('button', { name: 'Send a new passcode (41 s)' })).toBeTruthy();
    act(() => vi.advanceTimersByTime(41_000));
    const again = screen.getByRole('button', { name: 'Send a new passcode' });
    expect((again as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText('Wait a minute before asking for a new passcode.')).toBeNull();
  });

  it('500 from verify or from resend: the error banner', async () => {
    reloaded([fail(500, 'INTERNAL_ERROR'), fail(500, 'INTERNAL_ERROR')]);
    click('Verify');
    expect(await screen.findByText('Something went wrong on our side.')).toBeTruthy();
    click('Send a new passcode');
    expect(await screen.findByText('Something went wrong on our side.')).toBeTruthy();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });
});
