// The two pieces Money Transfer's views share, and its done view
// (transfer.svg, the 201 board). Split from Transfer.tsx (D99: 150 lines).
import { Alert, Button, Link, Paper, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router';
import { formatWhen } from '../api/dates';
import { formatShekels } from '../api/money';
import type { components } from '../api/schema';
import { AppLayout } from '../components/AppLayout';
import { NativeAd } from '../theme/Y2kSponsored';

type Transaction = components['schemas']['Transaction'];

/** The card both views share, in the logged-in frame. */
export function TransferCard(props: { email: string; children: ReactNode }) {
  return (
    <AppLayout email={props.email} page="Send money">
      <Paper variant="outlined" sx={{ p: 4, maxWidth: 480, mx: 'auto' }}>
        <Typography variant="h5" component="h1" sx={{ mb: 3 }}>
          Send money
        </Typography>
        {props.children}
        <NativeAd page="Send money" />
      </Paper>
    </AppLayout>
  );
}

export const backLink = (
  <Link component={RouterLink} to="/dashboard" sx={{ textAlign: 'center' }}>
    Back to dashboard
  </Link>
);

/** "Transfer done" with the new row, then "Send another". */
export function TransferDone(props: { email: string; row: Transaction; onAnother: () => void }) {
  const { row } = props;
  return (
    <TransferCard email={props.email}>
      <Alert severity="success" sx={{ mb: 3 }}>
        Transfer done
      </Alert>
      <Stack direction="row" spacing={2} sx={{ mb: 3 }}>
        <Typography variant="body2" color="text.secondary">
          {formatWhen(row.createdAt)}
        </Typography>
        <Typography variant="body2" sx={{ flexGrow: 1 }}>
          {row.counterpartyEmail}
        </Typography>
        {/* The sender's view: negative (spec, 201). */}
        <Typography variant="body2">{formatShekels(row.amountAgorot, { signed: true })}</Typography>
      </Stack>
      <Stack spacing={3}>
        <Button variant="contained" size="large" onClick={props.onAnother}>
          Send another
        </Button>
        {backLink}
      </Stack>
    </TransferCard>
  );
}
