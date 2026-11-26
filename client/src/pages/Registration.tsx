// Registration (rows 1a-1c, 2a; docs/design/registration.svg, boards 1-6).
// Two steps under one parent route: /signup (sign up) and /signup/passcode
// (verify, next PR). Verify must send the sign-up's password again (D61),
// so the parent keeps it in memory between the steps.
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Link,
  Stack,
  TextField,
} from '@mui/material';
import { type SubmitEvent, useState } from 'react';
import {
  Link as RouterLink,
  Outlet,
  useNavigate,
  useOutletContext,
} from 'react-router';
import { bannerText, fieldText } from '../api/errors';
import { ApiError, api } from '../api/http';
import type { components } from '../api/schema';
import { AuthCard } from '../components/AuthCard';
import { ErrorBanner } from '../components/ErrorBanner';

type EmailOnly = components['schemas']['EmailOnly'];

/** What the two steps share through the parent route. */
export type SignupContext = {
  /** null after a reload: then step 2 asks for it again (D107). */
  password: string | null;
  setPassword: (password: string) => void;
};

/** The parent of both steps. The password lives only in this component's
 * state, never in storage or navigation state: both outlive a reload. */
export function SignupFlow() {
  const [password, setPassword] = useState<string | null>(null);
  const context: SignupContext = { password, setPassword };
  return <Outlet context={context} />;
}

export function SignUpStep() {
  const navigate = useNavigate();
  const { setPassword: keepPassword } = useOutletContext<SignupContext>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function onSubmit(event: SubmitEvent) {
    event.preventDefault(); // the page stays; React sends the request
    setBusy(true);
    setError(null);
    try {
      // 201 = a new account; 200 = an unverified one got a new passcode.
      const saved = await api<EmailOnly>('/auth/signup', {
        method: 'POST',
        json: { email, password, phone },
      });
      keepPassword(password);
      // The server's form of the email (trimmed, lowercase) for step 2.
      navigate('/signup/passcode', { state: { email: saved.email } });
    } catch (err) {
      // A network failure has no code: show it as the 500 banner.
      setError(err instanceof ApiError ? err : new ApiError(0, 'INTERNAL_ERROR'));
      setBusy(false);
    }
  }

  // The client's own text under each field a 400 named (D105).
  const named = (field: string) =>
    error?.details?.some((d) => d.field === field) ?? false;
  const taken = error?.code === 'EMAIL_TAKEN'; // 409: under Email, no banner
  // 422 (D128): the mail provider refused the address: under Email too.
  const refused = error?.code === 'EMAIL_UNDELIVERABLE';
  const wait = error?.code === 'RESEND_TOO_SOON' ? error.retryAfterSeconds : undefined;

  return (
    <AuthCard step="Step 1 of 2" heading="Create your account">
      {error?.code === 'RESEND_TOO_SOON' && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          {bannerText(error.code)}
          {wait !== undefined && <div>You can ask again in {wait} s.</div>}
        </Alert>
      )}
      {error && !taken && !refused && error.code !== 'RESEND_TOO_SOON' && (
        <ErrorBanner error={error} />
      )}
      <Stack component="form" spacing={3} onSubmit={onSubmit} noValidate>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={taken || refused || named('email')}
          helperText={
            taken ? (
              <Box component="span" sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{bannerText('EMAIL_TAKEN')}</span>
                <Link component={RouterLink} to="/login">
                  Log in instead
                </Link>
              </Box>
            ) : refused ? (
              bannerText('EMAIL_UNDELIVERABLE')
            ) : named('email') ? (
              fieldText('email')
            ) : undefined
          }
          disabled={busy}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={named('password')}
          helperText={named('password') ? fieldText('password') : '15-64 characters'}
          disabled={busy}
        />
        <TextField
          label="Phone"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={named('phone')}
          helperText={
            named('phone')
              ? fieldText('phone')
              : 'International format, such as +972501234567'
          }
          disabled={busy}
        />
        <Button
          type="submit"
          variant="contained"
          size="large"
          disabled={busy}
          startIcon={busy ? <CircularProgress size={20} /> : undefined}
        >
          Create account
        </Button>
        <Link component={RouterLink} to="/login">
          Already have an account? Log in
        </Link>
      </Stack>
    </AuthCard>
  );
}
