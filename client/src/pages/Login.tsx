// Login (rows 4a-4b; signed-out banners for 3d and 6a). docs/design/login.svg.
// A wrong email and a wrong password get the same banner, never a message
// under one field: that would tell an attacker which emails exist (E1).
import {
  Alert,
  Button,
  CircularProgress,
  Divider,
  Link,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { type SubmitEvent, useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router';
import { fieldText } from '../api/errors';
import { ApiError, api } from '../api/http';
import { AuthCard } from '../components/AuthCard';
import { ErrorBanner } from '../components/ErrorBanner';

/** Why the user was sent here; set by Log out and the login guard. */
export type Notice = 'loggedOut' | 'notLoggedIn' | 'sessionEnded' | 'demoEnded';

const NOTICES = {
  loggedOut: { severity: 'info', text: 'You are logged out.' },
  notLoggedIn: { severity: 'info', text: 'You are not logged in.' },
  sessionEnded: { severity: 'warning', text: 'Log in again.' },
  // WB-126 R11: the button below makes a new demo.
  demoEnded: { severity: 'info', text: 'Your demo ended. Try the demo again for a new one.' },
} as const;

/** The two ways in: the form's login, or the demo button (D125). */
type Entry = '/auth/login' | '/auth/demo';

export function Login() {
  const navigate = useNavigate();
  const state = useLocation().state as { notice?: Notice } | null;
  const notice = state?.notice ? NOTICES[state.notice] : undefined;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Which request is running, so its own button shows the spinner; both
  // buttons and the fields are disabled while either runs.
  const [pending, setPending] = useState<Entry | null>(null);
  const busy = pending !== null;
  const spinner = (entry: Entry) =>
    pending === entry ? <CircularProgress size={20} /> : undefined;
  const [error, setError] = useState<ApiError | null>(null);

  // Log in (`/auth/login` with the form) or start a demo (`/auth/demo`,
  // D125, no body); both set the cookies, then the dashboard opens.
  async function enter(path: Entry, json?: object) {
    setPending(path);
    setError(null);
    try {
      await api(path, { method: 'POST', json });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      // A network failure has no code: show it as the 500 banner.
      setError(err instanceof ApiError ? err : new ApiError(0, 'INTERNAL_ERROR'));
      setPending(null);
    }
  }

  function onSubmit(event: SubmitEvent) {
    event.preventDefault(); // the page stays; React sends the request
    void enter('/auth/login', { email, password });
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
          startIcon={spinner('/auth/login')}
        >
          Log in
        </Button>
        <Link component={RouterLink} to="/signup">
          New here? Create an account
        </Link>
      </Stack>
      <Divider sx={{ my: 3 }}>or</Divider>
      <Stack spacing={1}>
        <Button
          variant="outlined"
          size="large"
          disabled={busy}
          startIcon={spinner('/auth/demo')}
          onClick={() => void enter('/auth/demo')}
        >
          Try the demo
        </Button>
        <Typography variant="body2" color="text.secondary">
          A new account with a random balance, no sign-up. It is deleted
          after 24 hours.
        </Typography>
      </Stack>
    </AuthCard>
  );
}
