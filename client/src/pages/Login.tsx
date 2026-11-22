// Login (rows 4a-4b; signed-out banners for 3d and 6a). docs/design/login.svg.
// A wrong email and a wrong password get the same banner, never a message
// under one field: that would tell an attacker which emails exist (E1).
import {
  Alert,
  Button,
  CircularProgress,
  Link,
  Stack,
  TextField,
} from '@mui/material';
import { type SubmitEvent, useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router';
import { fieldText } from '../api/errors';
import { ApiError, api } from '../api/http';
import { AuthCard } from '../components/AuthCard';
import { ErrorBanner } from '../components/ErrorBanner';

/** Why the user was sent here; set by Log out and the login guard. */
export type Notice = 'loggedOut' | 'notLoggedIn' | 'sessionEnded';

const NOTICES = {
  loggedOut: { severity: 'info', text: 'You are logged out.' },
  notLoggedIn: { severity: 'info', text: 'You are not logged in.' },
  sessionEnded: { severity: 'warning', text: 'Log in again.' },
} as const;

export function Login() {
  const navigate = useNavigate();
  const state = useLocation().state as { notice?: Notice } | null;
  const notice = state?.notice ? NOTICES[state.notice] : undefined;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function onSubmit(event: SubmitEvent) {
    event.preventDefault(); // the page stays; React sends the request
    setBusy(true);
    setError(null);
    try {
      await api('/auth/login', { method: 'POST', json: { email, password } });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      // A network failure has no code: show it as the 500 banner.
      setError(err instanceof ApiError ? err : new ApiError(0, 'INTERNAL_ERROR'));
      setBusy(false);
    }
  }

  // The client's own text under a field the 400 named (D105).
  const fieldError = (field: string) =>
    error?.details?.some((d) => d.field === field) ? fieldText(field) : undefined;

  return (
    <AuthCard heading="Log in">
      {notice && !error && (
        <Alert severity={notice.severity} sx={{ mb: 3 }}>
          {notice.text}
        </Alert>
      )}
      {error && (
        <ErrorBanner
          error={error}
          action={
            error.code === 'EMAIL_NOT_VERIFIED' && (
              <Link component={RouterLink} to="/signup">
                Sign up again
              </Link>
            )
          }
        />
      )}
      <Stack component="form" spacing={3} onSubmit={onSubmit} noValidate>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldError('email') !== undefined}
          helperText={fieldError('email')}
          disabled={busy}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldError('password') !== undefined}
          helperText={fieldError('password')}
          disabled={busy}
        />
        <Button
          type="submit"
          variant="contained"
          size="large"
          disabled={busy}
          startIcon={busy ? <CircularProgress size={20} /> : undefined}
        >
          Log in
        </Button>
        <Link component={RouterLink} to="/signup">
          New here? Create an account
        </Link>
      </Stack>
    </AuthCard>
  );
}
