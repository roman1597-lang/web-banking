// The page behind the mailed link, `/call#<code>` (D205, D208): support
// joins a customer's call with no login. The code stays in the address, so
// a reload can join again. Pressing hang up closes the call for both sides
// (D209); a closed tab or a lost phone tells the server nothing.
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';
import { useState } from 'react';
import { useLocation } from 'react-router';
import type { Call } from '../api/calls';
import { ApiError, api } from '../api/http';
import { AuthCard } from '../components/AuthCard';
import { CallFrame } from '../components/CallFrame';
import { ErrorBanner } from '../components/ErrorBanner';
import { focusOnShow } from './SupportForm';

/** `closing` = the video is gone and the server is being told. */
type View = 'ready' | 'closing' | 'untold' | 'closed';

export function JoinCall() {
  // A browser never sends the `#` part to a server; only Join does.
  const code = useLocation().hash.slice(1);
  const [call, setCall] = useState<Call | null>(null);
  const [view, setView] = useState<View>('ready');
  const [busy, setBusy] = useState(false);
  const [noScript, setNoScript] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function join() {
    setBusy(true);
    setError(null);
    setNoScript(false);
    try {
      setCall(await api<Call>('/calls/invited', { method: 'POST', json: { code } }));
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'INTERNAL_ERROR'));
    }
    setBusy(false);
  }

  async function close() {
    setCall(null);
    setView('closing');
    try {
      await api('/calls/invited/end', { method: 'POST', json: { code } });
      setView('closed');
    } catch (err) {
      // A 404: nothing is left to close, so it counts as closed (the spec).
      const gone = err instanceof ApiError && err.code === 'INVITE_NOT_FOUND';
      setView(gone ? 'closed' : 'untold');
    }
  }

  if (call)
    return (
      <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', p: { xs: 1, sm: 3 } }}>
        <Typography variant="h6" component="h1" ref={focusOnShow} tabIndex={-1} sx={{ mb: 1 }}>
          Support call
        </Typography>
        <CallFrame
          call={call}
          onHangUp={() => void close()}
          onFail={() => {
            setCall(null);
            setNoScript(true);
          }}
        />
        {/* The same as Jitsi's hang up, for when its screen is stuck. */}
        <Button color="error" fullWidth sx={{ mt: 1 }} onClick={() => void close()}>
          Close the call for both
        </Button>
      </Box>
    );

  return (
    <AuthCard heading="Support call">
      {view === 'closing' && <CircularProgress aria-label="Closing the call" />}
      {view === 'closed' && (
        <Alert severity="success">
          You closed the call. The customer sees that the session is closed.
        </Alert>
      )}
      {view === 'untold' && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={() => void close()}>
              Retry
            </Button>
          }
        >
          The customer was not told that you hung up, and the call is still open.
        </Alert>
      )}
      {view === 'ready' && !code && (
        <Alert severity="error">This link is incomplete. Open it from the email.</Alert>
      )}
      {view === 'ready' && code && (
        <>
          {error && <ErrorBanner error={error} />}
          {noScript && (
            <Alert severity="error" sx={{ mb: 3 }}>
              The call screen did not load.
            </Alert>
          )}
          <Typography sx={{ mb: 3 }}>
            A customer asked for a video call. After you join, this link works only in this
            browser.
          </Typography>
          <Button
            variant="contained"
            size="large"
            fullWidth
            disabled={busy}
            startIcon={busy ? <CircularProgress size={20} /> : undefined}
            onClick={() => void join()}
          >
            Join
          </Button>
        </>
      )}
    </AuthCard>
  );
}
