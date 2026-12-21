// Talk to support (D207-D210; docs/design.md, section 1): pick a topic,
// then a video call with support in this page. The call stays open until
// support hangs up; `call:ended` then closes this screen too.
import { Alert } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Call, CallTopic } from '../api/calls';
import { ApiError, SessionEnded, api } from '../api/http';
import { useNotices } from '../auth/Notices';
import { useAccount } from '../auth/RequireLogin';
import { AppLayout } from '../components/AppLayout';
import { CallFrame } from '../components/CallFrame';
import { type Off, SupportForm } from './SupportForm';

export function Support() {
  const account = useAccount();
  const navigate = useNavigate();
  const { onCallEnded } = useNotices();
  const [topic, setTopic] = useState<CallTopic | ''>('');
  const [call, setCall] = useState<Call | null>(null);
  const [joined, setJoined] = useState(false); // support is in this call
  const [off, setOff] = useState<Off | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const callId = useRef<string | null>(null); // the last call, on screen or left
  const ended = useRef(new Set<string>()); // calls support has closed

  useEffect(
    () =>
      onCallEnded((id) => {
        ended.current.add(id);
        if (id !== callId.current) return; // an older call
        setCall(null);
        setTopic('');
        setOff('closed');
      }),
    [onCallEnded],
  );

  // D210: a call nobody joins ends on the server, which sends no push then.
  // Only the wait is timed; once support is in, the call has no end here.
  useEffect(() => {
    if (call?.answerWithinSeconds === undefined || joined) return;
    const timer = setTimeout(() => {
      setCall(null);
      setOff('unanswered');
    }, call.answerWithinSeconds * 1000);
    return () => clearTimeout(timer);
  }, [call, joined]);

  /** Starts a call, or returns to the open one: the server knows which. */
  async function connect(about: CallTopic) {
    setBusy(true);
    setError(null);
    try {
      const next = await api<Call>('/calls', { method: 'POST', json: { topic: about } });
      callId.current = next.callId;
      // The push can overtake this answer: then the call is over already.
      const over = ended.current.has(next.callId);
      if (over) setTopic('');
      setJoined(false);
      setCall(over ? null : next);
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
  function leave(why: Off) {
    setCall(null);
    setOff(why);
  }

  if (call)
    return (
      <AppLayout email={account.email} page="Talk to support">
        {!joined && (
          <Alert severity="info" sx={{ mb: 2 }}>
            We told support. They join if they're free.
          </Alert>
        )}
        <CallFrame
          call={call}
          onHangUp={() => leave('left')}
          onFail={() => leave('failed')}
          onJoined={() => setJoined(true)}
        />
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
      onConnect={(about) => void connect(about)}
    />
  );
}
