// The page behind the mailed link, `/call#<code>` (D205, D208): support
// joins a customer's call with no login. The code stays in the address, so
// a reload can join again. Pressing hang up closes the call for both sides
// (D209); a closed tab or a lost phone tells the server nothing.
//
// Another customer's link opened in this tab changes only the `#` part, and
// the browser then keeps the page. So each state below holds the code it is
// about: a hang-up must close the call that was joined, not the new link's.
import { Box, Button, Typography } from '@mui/material';
import { useRef, useState } from 'react';
import { useLocation } from 'react-router';
import type { Call } from '../api/calls';
import { ApiError, api } from '../api/http';
import { CallFrame } from '../components/CallFrame';
import { type Ending, JoinCard, type Problem } from './JoinCard';
import { focusOnShow } from './SupportForm';

const asError = (err: unknown) =>
  err instanceof ApiError ? err : new ApiError(0, 'INTERNAL_ERROR');

export function JoinCall() {
  // A browser never sends the `#` part to a server. Only a press does, in
  // the body: Join, the hang-up, and closing the call without joining.
  const code = useLocation().hash.slice(1);
  const [joined, setJoined] = useState<{ code: string; call: Call } | null>(null);
  const [ending, setEnding] = useState<Ending | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const closing = useRef(false); // Jitsi's hang up and our button: one request

  async function join() {
    setBusy(true);
    setProblem(null);
    setEnding(null);
    try {
      const call = await api<Call>('/calls/invited', { method: 'POST', json: { code } });
      setJoined({ code, call });
    } catch (err) {
      setProblem({ code, error: asError(err) });
    }
    setBusy(false);
  }

  /** Closes the call of `about`. `wasIn` = this page had joined it, so a 404
   * means that it is closed already (the spec). Without that, a 404 can also
   * mean another browser's call, and the page must not claim a success. */
  async function close(about: string, wasIn: boolean) {
    if (closing.current) return;
    closing.current = true;
    setJoined(null);
    setProblem(null);
    setEnding({ code: about, wasIn, state: 'closing' });
    let state: Ending['state'] = 'closed';
    try {
      await api('/calls/invited/end', { method: 'POST', json: { code: about } });
    } catch (err) {
      const gone = asError(err).code === 'INVITE_NOT_FOUND';
      state = !gone ? 'untold' : wasIn ? 'closed' : 'none';
    }
    closing.current = false;
    setEnding({ code: about, wasIn, state });
  }

  if (!joined)
    return (
      <JoinCard
        code={code}
        busy={busy}
        problem={problem?.code === code ? problem : null}
        // A hang-up still unsent goes before a new link; a finished one not.
        ending={
          ending && (ending.code === code || ending.state === 'closing' || ending.state === 'untold')
            ? ending
            : null
        }
        onJoin={() => void join()}
        onClose={(about, wasIn) => void close(about, wasIn)}
      />
    );
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', p: { xs: 1, sm: 3 } }}>
      <Typography variant="h6" component="h1" ref={focusOnShow} tabIndex={-1} sx={{ mb: 1 }}>
        Support call
      </Typography>
      <CallFrame
        call={joined.call}
        onHangUp={() => void close(joined.code, true)}
        onFail={() => {
          setJoined(null);
          setProblem({ code: joined.code, error: 'noScript' });
        }}
      />
      {/* The same as Jitsi's hang up, for when its screen is stuck. */}
      <Button color="error" fullWidth sx={{ mt: 1 }} onClick={() => void close(joined.code, true)}>
        Close the call for both
      </Button>
    </Box>
  );
}
