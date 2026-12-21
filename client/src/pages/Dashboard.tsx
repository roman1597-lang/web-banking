// Dashboard (rows 3a-3c, 5c; docs/design/dashboard.svg, boards 1-4). The
// login guard has already fetched GET /api/account and owns its 500 board
// (banner + Retry); this page draws the account. DashboardSkeleton is the
// loading board: the same frame, grey bars instead of numbers (D103).
import {
  Button,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import type { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router';
import { formatWhen } from '../api/dates';
import { formatShekels } from '../api/money';
import { useAccount } from '../auth/RequireLogin';
import { AppLayout } from '../components/AppLayout';
import { BalanceSponsor, NativeAd } from '../theme/Y2kSponsored';

/** What both boards share: the Balance card with its two buttons, then the
 * "Recent transactions" card. */
function Frame(props: { email: string | null; balance: ReactNode; list: ReactNode }) {
  return (
    <AppLayout email={props.email} page="Dashboard">
      <Paper
        variant="outlined"
        sx={{ p: { xs: 3, sm: 4 }, mb: 4, display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', justifyContent: 'space-between' }}
      >
        <div>
          <Typography variant="body2" color="text.secondary">
            Balance
          </Typography>
          {props.balance}
          <BalanceSponsor />
        </div>
        <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap' }}>
          <Button component={RouterLink} to="/support" variant="outlined" size="large">
            Talk to support
          </Button>
          <Button component={RouterLink} to="/transfer" variant="contained" size="large">
            Send money
          </Button>
        </Stack>
      </Paper>
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 4 } }}>
        <Typography variant="h6" component="h2" sx={{ mb: 2 }}>
          Recent transactions
        </Typography>
        {props.list}
      </Paper>
      <NativeAd page="Dashboard" />
    </AppLayout>
  );
}

function Header() {
  return (
    <TableHead>
      <TableRow>
        <TableCell sx={{ color: 'text.secondary' }}>Date</TableCell>
        <TableCell sx={{ color: 'text.secondary' }}>With</TableCell>
        <TableCell align="right" sx={{ color: 'text.secondary' }}>
          Amount
        </TableCell>
      </TableRow>
    </TableHead>
  );
}

export function Dashboard() {
  const account = useAccount();
  // As the server sent them: newest first, at most 10 (D10).
  const rows = account.transactions;
  const list =
    rows.length === 0 ? (
      <Typography color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
        No transactions yet
      </Typography>
    ) : (
      <Table size="small">
        <Header />
        <TableBody>
          {rows.map((t) => (
            <TableRow key={t.id}>
              <TableCell sx={{ color: 'text.secondary' }}>{formatWhen(t.createdAt)}</TableCell>
              <TableCell>{t.counterpartyEmail}</TableCell>
              {/* Signed for the viewer (D37): received is green. */}
              <TableCell
                align="right"
                // nowrap: a sign never parts from its amount on a phone
                sx={{ color: t.amountAgorot > 0 ? 'success.main' : 'text.primary', whiteSpace: 'nowrap' }}
              >
                {formatShekels(t.amountAgorot, { signed: true })}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  return (
    <Frame
      email={account.email}
      balance={
        <Typography variant="h4" component="p">
          {formatShekels(account.balanceAgorot)}
        </Typography>
      }
      list={list}
    />
  );
}

/** The loading board: no email yet, a bar for the balance, 10 rows of bars
 * (the most the list can hold, D10), so nothing jumps when data comes. */
export function DashboardSkeleton() {
  const bar = (width: number) => <Skeleton variant="rounded" width={width} height={16} />;
  return (
    <Frame
      email={null}
      balance={<Skeleton variant="rounded" width={192} height={40} />}
      list={
        <Table size="small" aria-label="Loading" aria-busy="true">
          <Header />
          <TableBody>
            {Array.from({ length: 10 }, (_, i) => (
              <TableRow key={i}>
                <TableCell>{bar(144)}</TableCell>
                <TableCell>{bar(192)}</TableCell>
                <TableCell align="right" sx={{ '& > *': { ml: 'auto' } }}>
                  {bar(96)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      }
    />
  );
}
