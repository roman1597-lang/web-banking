// Talk to support (D207-D210; docs/design.md, section 1): pick a topic,
// then a video call with support in this page. The call stays open until
// support hangs up; `call:ended` then closes this screen too.
import { Alert, Box, Button, Paper, Typography } from '@mui/material';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Call, CallTopic } from '../api/calls';
import { ApiError, SessionEnded, api } from '../api/http';
import { useNotices } from '../auth/Notices';
import { useAccount } from '../auth/RequireLogin';
import { AppLayout } from '../components/AppLayout';
import { CallFrame } from '../components/CallFrame';
import { useChatHidden } from '../components/ChatDock';
import { type Off, SupportForm, focusOnShow } from './SupportForm';

/** The server's open call, as far as this page knows. */
type Open = { call: Call; topic: CallTopic };

// The server counts support as joined when they press Join; this page sees
// them only once they are in the room. So it waits a little longer.
const GRACE_S = 60;

export function Support() {
  const account = useAccount();
  const navigate = useNavigate();
  const { onCallEnded } = useNotices();
  const [topic, setTopic] = useState<CallTopic | ''>('');
  const [open, setOpen] = useState<Open | null>(null);
  const [shown, setShown] = useState(false); // the open call is on the screen
  const [leaving, setLeaving] = useState(false); // Jitsi is hanging up
  const [joined, setJoined] = useState(false); // support is in this call
  const [off, setOff] = useState<Off | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const lastId = useRef<string | null>(null); // the last call's id
  const ended = useRef(new Set<string>()); // calls support has closed
  useChatHidden(open !== null && shown);

  useEffect(
    () =>
      onCallEnded((id) => {
        ended.current.add(id);
        if (id !== lastId.current) return; // an older call
        setOpen(null);
        setTopic('');
        setOff('closed');
      }),
    [onCallEnded],
  );

  const timeUp = useEffectEvent(() => {
    setOpen(null);
    // Off the screen, nobody told this page whether support joined.
    setOff(shown ? 'unanswered' : 'unsure');
  });

  // D210: a call nobody answers ends on the server, which sends no push
  // then. The wait goes on while the customer has left the screen.
  useEffect(() => {
    const seconds = open?.call.answerWithinSeconds;
    if (seconds === undefined || joined) return;
    const timer = setTimeout(() => timeUp(), (seconds + GRACE_S) * 1000);
    return () => clearTimeout(timer);
  }, [open, joined]);

  /** Starts a call, or returns to the open one: the server knows which. */
  async function connect(about: CallTopic) {
    setBusy(true);
    setError(null);
    try {
      const call = await api<Call>('/calls', { method: 'POST', json: { topic: about } });
      lastId.current = call.callId;
      // The push can overtake this answer: then the call is over already.
      const over = ended.current.has(call.callId);
      setOpen(over ? null : { call, topic: about });
      setShown(true);
      setLeaving(false);
      setJoined(false);
      setTopic(over ? '' : about);
      setOff(over ? 'closed' : null);
    } catch (err) {
      if (err instanceof SessionEnded) {
        // A demo has no password to log in with again (WB-126 R11).
        const notice = account.demo ? 'demoEnded' : 'sessionEnded';
        navigate('/login', { replace: true, state: { notice } });
        return;
      }
      setError(err instanceof ApiError ? err : new ApiError(0, 'INTERNAL_ERROR'));
    }
    setBusy(false);
  }

  /** Takes the call off the screen; it stays open on the server. */
  function leave(why: 'left' | 'failed') {
    setShown(false);
    setOff(why);
  }

  if (open && shown)
    return (
      <AppLayout email={account.email} page="Talk to support" noPopUps>
        {/* The card gives the text its light ground in the Y2K theme too. */}
        <Paper variant="outlined" sx={{ p: { xs: 1, sm: 3 } }}>
          <Typography variant="h5" component="h1" ref={focusOnShow} tabIndex={-1} sx={{ mb: 2 }}>
            Talk to support
          </Typography>
          {!joined && (
            <Alert severity="info" sx={{ mb: 2 }}>
              We told support. They join if they're free.
            </Alert>
          )}
          <CallFrame
            call={open.call}
            leaving={leaving}
            onHangUp={() => leave('left')}
            onFail={() => leave('failed')}
            onJoined={(name) => {
              // The token's label (D208): a second tab of the customer's own
              // is `Customer`, and must not end the wait.
              if (name === 'Support') setJoined(true);
            }}
          />
          <Box sx={{ mt: 2, textAlign: 'center' }}>
            <Button disabled={leaving} onClick={() => setLeaving(true)}>
              Leave the call
            </Button>
          </Box>
        </Paper>
      </AppLayout>
    );

  return (
    <SupportForm
      email={account.email}
      topic={topic}
      onTopic={setTopic}
      off={off}
      busy={busy}
      error={error}
      openTopic={open?.topic}
      onConnect={(about) => void connect(about)}
    />
  );
}
