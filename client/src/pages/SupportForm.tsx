// Talk to support when no call is on the screen: why, then the topics and
// the button. Split from Support.tsx (D99: 150 lines).
import { Alert, Box, Button, CircularProgress, Paper, Stack, TextField, Typography } from '@mui/material';
import type { ReactNode, SubmitEvent } from 'react';
import { type CallTopic, TOPICS } from '../api/calls';
import type { ApiError } from '../api/http';
import { AppLayout } from '../components/AppLayout';
import { ErrorBanner } from '../components/ErrorBanner';
import { backLink } from './TransferDone';

/** Why no call is on the screen: the customer left it, its script failed,
 * nobody answered in time, support closed it, or they left it and its time
 * passed, so this page can't tell whether support came meanwhile. */
export type Off = 'left' | 'failed' | 'unanswered' | 'closed' | 'unsure';

/** A `ref` that moves the focus to its element when it appears, so a
 * keyboard or a screen reader goes on from there. (The element that had
 * the focus is gone; without this it falls back to the page's top.) */
export const focusOnShow = (element: HTMLElement | null) => element?.focus();

export function SupportForm(props: {
  email: string;
  topic: CallTopic | '';
  onTopic: (topic: CallTopic | '') => void;
  off: Off | null;
  busy: boolean;
  error: ApiError | null;
  openTopic: CallTopic | undefined; // of the call still open, if any
  onConnect: (topic: CallTopic) => void;
}) {
  const { topic, off, busy, error, openTopic } = props;

  function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (topic) props.onConnect(topic);
  }

  // Back into the call that is still open, with the topic it has.
  const back = (label: string) =>
    openTopic && (
      <Button
        color="inherit"
        disabled={busy}
        sx={{ whiteSpace: 'nowrap' }}
        onClick={() => props.onConnect(openTopic)}
      >
        {label}
      </Button>
    );
  const why: Record<Off, ReactNode> = {
    closed: (
      <Alert severity="info">
        This session is closed. To talk again, pick a topic and open a new one.
      </Alert>
    ),
    unanswered: (
      <Alert severity="info">Nobody could answer this time. You can open a new call.</Alert>
    ),
    unsure: (
      <Alert severity="info">
        Your call may be over by now. Press the button to check, or to open a new one.
      </Alert>
    ),
    left: (
      <Alert severity="info" action={back('Go back')}>
        You left the call. You can go back while it is still open.
      </Alert>
    ),
    failed: (
      <Alert severity="error" action={back('Retry')}>
        The call screen did not load.
      </Alert>
    ),
  };

  return (
    <AppLayout email={props.email} page="Talk to support">
      <Paper variant="outlined" sx={{ p: 4, maxWidth: 480, mx: 'auto' }}>
        <Typography variant="h5" component="h1" sx={{ mb: 3 }}>
          Talk to support
        </Typography>
        {error && <ErrorBanner error={error} />}
        {off && (
          <Box key={off} ref={focusOnShow} tabIndex={-1} sx={{ mb: 3 }}>
            {why[off]}
          </Box>
        )}
        {/* A call still open keeps its topic (the spec): only the way back. */}
        {!openTopic && (
          <Stack component="form" spacing={3} onSubmit={onSubmit} noValidate>
            {/* `native`: the browser's own list, the easiest one on a phone. */}
            <TextField
              select
              label="What is it about?"
              value={topic}
              onChange={(e) => props.onTopic(e.target.value as CallTopic | '')}
              disabled={busy}
              slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
            >
              <option value="" disabled>
                Pick a topic
              </option>
              {Object.entries(TOPICS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </TextField>
            <Button
              type="submit"
              variant="contained"
              size="large"
              disabled={busy || !topic}
              startIcon={busy ? <CircularProgress size={20} /> : undefined}
            >
              Talk to support
            </Button>
          </Stack>
        )}
        <Box sx={{ mt: 3, textAlign: 'center' }}>{backLink}</Box>
      </Paper>
    </AppLayout>
  );
}
