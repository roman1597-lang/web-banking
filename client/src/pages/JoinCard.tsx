// The Join page when no call is on the screen: Join, or how a call ended.
// Split from JoinCall.tsx (D99: 150 lines).
import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import type { ApiError } from '../api/http';
import { AuthCard } from '../components/AuthCard';
import { ErrorBanner } from '../components/ErrorBanner';
import { focusOnShow } from './SupportForm';

/** Why Join opened no call; `noScript` = 8x8's script did not load. */
export type Problem = { code: string; error: ApiError | 'noScript' };
/** The hang-up of `code`'s call. `untold` = the server did not get it;
 * `none` = this browser has no such call to close. */
export type Ending = {
  code: string;
  wasIn: boolean;
  state: 'closing' | 'untold' | 'closed' | 'none';
};

export function JoinCard(props: {
  code: string;
  busy: boolean;
  problem: Problem | null;
  ending: Ending | null;
  onJoin: () => void;
  onClose: (code: string, wasIn: boolean) => void;
}) {
  const { code, busy, problem, ending } = props;

  const how: Record<Ending['state'], ReactNode> = {
    closing: <CircularProgress aria-label="Closing the call" />,
    closed: (
      <Alert severity="success">
        You closed the call. The customer sees that the session is closed.
      </Alert>
    ),
    none: <Alert severity="info">This browser has no open call to close.</Alert>,
    untold: ending && (
      <Alert
        severity="error"
        action={
          <Button color="inherit" onClick={() => props.onClose(ending.code, ending.wasIn)}>
            Retry
          </Button>
        }
      >
        The customer was not told that you hung up, and the call is still open.
      </Alert>
    ),
  };
  if (ending)
    return (
      <AuthCard heading="Support call">
        <Box key={ending.state} ref={focusOnShow} tabIndex={-1}>
          {how[ending.state]}
        </Box>
      </AuthCard>
    );
  if (!code)
    return (
      <AuthCard heading="Support call">
        <Alert severity="error">This link is incomplete. Open it from the email.</Alert>
      </AuthCard>
    );

  // After a reload the server may refuse a new join (60 minutes) and still
  // take the hang-up (24 hours); a call whose script failed is open too.
  const mayBeOpen =
    problem !== null && (problem.error === 'noScript' || problem.error.code === 'INVITE_NOT_FOUND');
  return (
    <AuthCard heading="Support call">
      {problem?.error === 'noScript' && (
        <Alert severity="error" sx={{ mb: 3 }}>
          The call screen did not load.
        </Alert>
      )}
      {problem && problem.error !== 'noScript' && <ErrorBanner error={problem.error} />}
      <Typography sx={{ mb: 3 }}>
        A customer asked for a video call. After you join, this link works only in this browser.
      </Typography>
      <Stack spacing={2}>
        <Button
          variant="contained"
          size="large"
          disabled={busy}
          startIcon={busy ? <CircularProgress size={20} /> : undefined}
          onClick={props.onJoin}
        >
          Join
        </Button>
        {mayBeOpen && (
          <Button color="error" onClick={() => props.onClose(code, false)}>
            Close the call for both
          </Button>
        )}
      </Stack>
    </AuthCard>
  );
}
