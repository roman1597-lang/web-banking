// The dashboard data (spec `getAccount`, rows 3b, 3c, 5c): the balance and
// the last 10 transfers, newest first (D10), each signed for the viewer:
// -1050 when the viewer sent it, +1050 when the viewer received it (D37).
import type { Deps } from '../app';
import { ApiError } from '../errors';

export async function getAccount(deps: Deps, email: string) {
  const account = await deps.store.getAccount(email);
  if (!account?.verified || !account.phone) {
    throw new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.');
  }
  const transfers = await deps.store.recentTransfers(email, 10);
  return {
    email,
    phone: account.phone,
    balanceAgorot: account.balanceAgorot,
    transactions: transfers.map((t) => {
      const sent = t.fromEmail === email;
      return {
        id: t.id,
        amountAgorot: sent ? -t.amountAgorot : t.amountAgorot,
        counterpartyEmail: sent ? t.toEmail : t.fromEmail,
        createdAt: t.createdAt.toISOString(),
      };
    }),
  };
}
