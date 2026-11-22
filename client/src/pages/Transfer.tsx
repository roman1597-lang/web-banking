// Money Transfer (rows 5a-5c; docs/design/transfer.svg, boards 1-8). It
// sends agorot (D4) with an Idempotency-Key (D64): a new key per transfer,
// and the same key whenever the same body goes again after a 500 or no
// answer. If the first request committed before the failure, the server
// then answers with that transfer instead of moving the money twice.
import {
  Alert,
  Button,
  CircularProgress,
  Link,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { type ReactNode, type SubmitEvent, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router';
import { formatWhen } from '../api/dates';
import { fieldErrors } from '../api/errors';
import { ApiError, SessionEnded, api } from '../api/http';
import { formatShekels, toAgorot } from '../api/money';
import type { components } from '../api/schema';
import { useAccount } from '../auth/RequireLogin';
import { AppLayout } from '../components/AppLayout';
import { ErrorBanner } from '../components/ErrorBanner';

type TransferRequest = components['schemas']['TransferRequest'];
type Transaction = components['schemas']['Transaction'];

/** A request whose fate is unknown (500, no answer): resent exactly. */
type Unsure = { key: string; body: TransferRequest };

const sameBody = (a: TransferRequest, b: TransferRequest) =>
  a.toEmail === b.toEmail && a.amountAgorot === b.amountAgorot;

/** The card both views share, in the logged-in frame. */
function Card(props: { email: string; children: ReactNode }) {
  return (
    <AppLayout email={props.email}>
      <Paper variant="outlined" sx={{ p: 4, maxWidth: 480, mx: 'auto' }}>
        <Typography variant="h5" component="h1" sx={{ mb: 3 }}>
          Send money
        </Typography>
        {props.children}
      </Paper>
    </AppLayout>
  );
}

const back = (
  <Link component={RouterLink} to="/dashboard" sx={{ textAlign: 'center' }}>
    Back to dashboard
  </Link>
);

export function Transfer() {
  const account = useAccount();
  const navigate = useNavigate();
  const [toEmail, setToEmail] = useState('');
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
        navigate('/login', { replace: true, state: { notice: 'sessionEnded' } });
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
      // "10.555" or "ten" has no whole number of agorot to send. Shown as
      // the server's 400 would be; the server still checks every request.
      setError(new ApiError(400, 'VALIDATION_FAILED', [{ field: 'amountAgorot', message: '' }]));
      return;
    }
    const body = { toEmail, amountAgorot };
    // The same body as an unsure request is a retry of it: the same key.
    const key = unsure && sameBody(unsure.body, body) ? unsure.key : crypto.randomUUID();
    void post({ key, body });
  }

  function sendAnother() {
    setDone(null);
    setToEmail('');
    setAmount('');
  }

  if (done)
    return (
      <Card email={account.email}>
        <Alert severity="success" sx={{ mb: 3 }}>
          Transfer done
        </Alert>
        <Stack direction="row" spacing={2} sx={{ mb: 3 }}>
          <Typography variant="body2" color="text.secondary">
            {formatWhen(done.createdAt)}
          </Typography>
          <Typography variant="body2" sx={{ flexGrow: 1 }}>
            {done.counterpartyEmail}
          </Typography>
          {/* The sender's view: negative (spec, 201). */}
          <Typography variant="body2">{formatShekels(done.amountAgorot, { signed: true })}</Typography>
        </Stack>
        <Stack spacing={3}>
          <Button variant="contained" size="large" onClick={sendAnother}>
            Send another
          </Button>
          {back}
        </Stack>
      </Card>
    );

  const under = error ? fieldErrors(error.code, error.details) : {};
  // A 422 that belongs to a field shows only there; anything else gets the
  // banner (a 400 gets both).
  const banner =
    error !== null && (error.code === 'VALIDATION_FAILED' || Object.keys(under).length === 0);

  return (
    <Card email={account.email}>
      {banner && error && (
        <ErrorBanner
          error={error}
          action={
            unsure && (
              <Button color="inherit" disabled={busy} onClick={() => void post(unsure)}>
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
          helperText={under.toEmail}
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
        {back}
      </Stack>
    </Card>
  );
}
