// Registration, step 2: the passcode (rows 2b-2c, 6b; registration.svg,
// boards 7-15). Verify sends the email, the passcode and the sign-up's
// password (D61). A reload loses the password (it lived in memory only),
// so the step then asks for it (D107).
import {
  Alert,
  Button,
  CircularProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { type SubmitEvent, useEffect, useState } from 'react';
import {
  Navigate,
  useLocation,
  useNavigate,
  useOutletContext,
} from 'react-router';
import { bannerText, fieldText } from '../api/errors';
import { ApiError, api } from '../api/http';
import { AuthCard } from '../components/AuthCard';
import { ErrorBanner } from '../components/ErrorBanner';
import type { SignupContext } from './Registration';

// These two show under the Passcode field; every other error is a banner.
const UNDER_PASSCODE = new Set(['INVALID_PASSCODE', 'PASSCODE_EXPIRED']);

const asApiError = (err: unknown) =>
  // A network failure has no code: show it as the 500 banner.
  err instanceof ApiError ? err : new ApiError(0, 'INTERNAL_ERROR');

/** Seconds left until a deadline, redrawn each second. A deadline, not a
 * counter: a late timer cannot make it drift. */
function useCountdown() {
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= until) setUntil(null); // done: the effect clears the timer
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  const start = (seconds: number) => {
    const t = Date.now();
    setNow(t);
    setUntil(t + seconds * 1000);
  };
  const left = until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
  return { left, start };
}

export function PasscodeStep() {
  const navigate = useNavigate();
  const email = (useLocation().state as { email?: string } | null)?.email;
  const { password: kept } = useOutletContext<SignupContext>();
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [locked, setLocked] = useState(false); // 429 until a new passcode
  const [sent, setSent] = useState(false); // the resend 204 banner
  const [resending, setResending] = useState(false);
  const countdown = useCountdown();

  // Opened without step 1 (a bookmark, a new tab): start at step 1.
  if (email === undefined) return <Navigate to="/signup" replace />;

  async function onVerify(event: SubmitEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      await api('/auth/verify', {
        method: 'POST',
        json: { email, passcode, password: kept ?? password },
      });
      navigate('/dashboard', { replace: true }); // logged in: both cookies set
    } catch (err) {
      const e = asApiError(err);
      if (e.code === 'TOO_MANY_TRIES') setLocked(true); // this passcode is spent
      setError(e);
      setBusy(false);
    }
  }

  async function onResend() {
    setResending(true);
    setError(null);
    setSent(false);
    try {
      await api('/auth/passcode/resend', { method: 'POST', json: { email } });
      setSent(true);
      setLocked(false); // a new passcode gets new tries
    } catch (err) {
      const e = asApiError(err);
      // 429: no banner; the button counts down from Retry-After (D10: 60 s).
      if (e.code === 'RESEND_TOO_SOON') countdown.start(e.retryAfterSeconds ?? 60);
      else setError(e);
    }
    setResending(false);
  }

  const named = (field: string) =>
    error?.details?.some((d) => d.field === field) ?? false;
  const underPasscode =
    error && UNDER_PASSCODE.has(error.code)
      ? bannerText(error.code)
      : named('passcode')
        ? fieldText('passcode')
        : undefined;
  const waiting = countdown.left > 0;

  return (
    <AuthCard step="Step 2 of 2" heading="Enter your passcode">
      {sent && (
        <Alert severity="success" sx={{ mb: 3 }}>
          A new passcode was sent, if the account needs one.
        </Alert>
      )}
      {error && !UNDER_PASSCODE.has(error.code) && <ErrorBanner error={error} />}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        We sent a 6-digit passcode to {email}.
      </Typography>
      <Stack component="form" spacing={3} onSubmit={onVerify} noValidate>
        {kept === null && (
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={named('password')}
            helperText={
              named('password') ? fieldText('password') : 'The one you chose in step 1'
            }
            disabled={busy}
          />
        )}
        <TextField
          label="Passcode"
          autoComplete="one-time-code"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          error={underPasscode !== undefined}
          helperText={underPasscode}
          disabled={busy}
          slotProps={{ htmlInput: { inputMode: 'numeric' } }}
        />
        <Button
          type="submit"
          variant="contained"
          size="large"
          disabled={busy || locked}
          startIcon={busy ? <CircularProgress size={20} /> : undefined}
        >
          Verify
        </Button>
        <Stack spacing={0.5} sx={{ alignItems: 'center' }}>
          <Button onClick={onResend} disabled={resending || waiting}>
            {waiting
              ? `Send a new passcode (${countdown.left} s)`
              : 'Send a new passcode'}
          </Button>
          {waiting && (
            <Typography variant="caption" color="error">
              {bannerText('RESEND_TOO_SOON')}
            </Typography>
          )}
        </Stack>
      </Stack>
    </AuthCard>
  );
}
