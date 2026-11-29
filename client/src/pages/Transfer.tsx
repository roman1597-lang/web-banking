// Money Transfer (rows 5a-5c; docs/design/transfer.svg, boards 1-8). It
// sends agorot (D4) with an Idempotency-Key (D64): a new key per transfer,
// and the same key whenever the same body goes again after a 500 or no
// answer. If the first request committed before the failure, the server
// then answers with that transfer instead of moving the money twice.
import { Button, CircularProgress, Stack, TextField } from '@mui/material';
import { type SubmitEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { DEMO_RECEIVER } from '../api/demo';
import { fieldErrors } from '../api/errors';
import { ApiError, SessionEnded, api } from '../api/http';
import { overMaximum, toAgorot } from '../api/money';
import type { components } from '../api/schema';
import { useAccount } from '../auth/RequireLogin';
import { ErrorBanner } from '../components/ErrorBanner';
import { TransferCard, TransferDone, backLink } from './TransferDone';

type TransferRequest = components['schemas']['TransferRequest'];
type Transaction = components['schemas']['Transaction'];

/** A request whose fate is unknown (500, no answer): resent exactly. */
type Unsure = { key: string; body: TransferRequest };

const sameBody = (a: TransferRequest, b: TransferRequest) =>
  a.toEmail === b.toEmail && a.amountAgorot === b.amountAgorot;

export function Transfer() {
  const account = useAccount();
  const navigate = useNavigate();
  // D125: a demo account may send only to the demo receiver, so its form
  // starts (and restarts) with that email filled in. The server says which
  // account is a demo (WB-126); the page never guesses from the email.
  const demo = account.demo;
  const firstTo = demo ? DEMO_RECEIVER : '';
  const [toEmail, setToEmail] = useState(firstTo);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [unsure, setUnsure] = useState<Unsure | null>(null);
  const [done, setDone] = useState<Transaction | null>(null);

  async function post(request: Unsure) {
    setBusy(true);
    setError(null);
    try {
      const row = await api<Transaction>('/transfers', {
        method: 'POST',
        json: request.body,
        headers: { 'Idempotency-Key': request.key },
      });
      setUnsure(null);
      setDone(row);
    } catch (err) {
      // The refresh failed (D32): the session is over, nothing was sent.
      if (err instanceof SessionEnded) {
        // A demo has no password to log in with again (WB-126 R11).
        const notice = demo ? 'demoEnded' : 'sessionEnded';
        navigate('/login', { replace: true, state: { notice } });
        return;
      }
      const e = err instanceof ApiError ? err : new ApiError(0, 'INTERNAL_ERROR');
      // 500 or no answer (status 0): the money may have moved, so keep the
      // request for a retry. A 4xx was refused: nothing to retry.
      setUnsure(e.status === 0 || e.status >= 500 ? request : null);
      setError(e);
    }
    setBusy(false);
  }

  function onSend(event: SubmitEvent) {
    event.preventDefault();
    const amountAgorot = toAgorot(amount);
    if (amountAgorot === null) {
      // Past 2^53 - 1 agorot: more than any balance, so the 422 text.
      // "10.555" or "ten" has no whole number of agorot to send: the 400
      // text. Shown as the server would; it still checks every request.
      setError(
        overMaximum(amount)
          ? new ApiError(422, 'INSUFFICIENT_FUNDS')
          : new ApiError(400, 'VALIDATION_FAILED', [{ field: 'amountAgorot', message: '' }]),
      );
      return;
    }
    const body = { toEmail, amountAgorot };
    // The same body as an unsure request is a retry of it: the same key.
    const key = unsure && sameBody(unsure.body, body) ? unsure.key : crypto.randomUUID();
    void post({ key, body });
  }

  function sendAnother() {
    setDone(null);
    setToEmail(firstTo);
    setAmount('');
  }

  if (done)
    return <TransferDone email={account.email} row={done} onAnother={sendAnother} />;

  const under = error ? fieldErrors(error.code, error.details) : {};
  // A 422 that belongs to a field shows only there; anything else gets the
  // banner (a 400 gets both).
  const banner =
    error !== null && (error.code === 'VALIDATION_FAILED' || Object.keys(under).length === 0);
  // Retry resends the unsure body, so it shows only while the form still
  // holds that body (audit 2026-11-22). An edited form sends with Send: a
  // new key, unless edited back to the same body (then the same key, D64).
  const retry =
    unsure && sameBody(unsure.body, { toEmail, amountAgorot: toAgorot(amount) ?? -1 }) ? unsure : null;

  return (
    <TransferCard email={account.email}>
      {banner && error && (
        <ErrorBanner
          error={error}
          action={
            retry && (
              <Button color="inherit" disabled={busy} onClick={() => void post(retry)}>
                Retry
              </Button>
            )
          }
        />
      )}
      <Stack component="form" spacing={3} onSubmit={onSend} noValidate>
        <TextField
          label="To (email)"
          type="email"
          value={toEmail}
          onChange={(e) => setToEmail(e.target.value)}
          error={under.toEmail !== undefined}
          helperText={under.toEmail ?? (demo ? `Demo accounts send only to ${DEMO_RECEIVER}` : undefined)}
          disabled={busy}
        />
        <TextField
          label="Amount (₪)"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={under.amountAgorot !== undefined}
          helperText={under.amountAgorot ?? 'Up to 2 decimals, such as 10.50'}
          disabled={busy}
          slotProps={{ htmlInput: { inputMode: 'decimal' } }}
        />
        <Button
          type="submit"
          variant="contained"
          size="large"
          disabled={busy}
          startIcon={busy ? <CircularProgress size={20} /> : undefined}
        >
          Send
        </Button>
        {backLink}
      </Stack>
    </TransferCard>
  );
}
