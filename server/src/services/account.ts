// The dashboard data (spec `getAccount`, rows 3b, 3c, 5c): the balance and
// the last 10 transfers, newest first (D10), each signed for the viewer:
// -1050 when the viewer sent it, +1050 when the viewer received it (D37).
import type { Deps } from '../app';
import { ApiError } from '../errors';

// No return type is written: TypeScript infers it from the `return` below
// (an object with email, phone, balance and transactions).
export async function getAccount(deps: Deps, email: string) {
  const account = await deps.store.getAccount(email);
  // `?.` stops safely if `account` is undefined. The condition is true when
  // the account is missing, unverified, or has no phone. (Checking
  // `!account.phone` also tells TypeScript that `phone` is a string below.)
  if (!account?.verified || !account.phone) {
    throw new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.');
  }
  // The 10 newest transfers involving this user.
  const transfers = await deps.store.recentTransfers(email, 10);
  return {
    email,
    phone: account.phone,
    balanceAgorot: account.balanceAgorot,
    // `.map` turns each stored Transfer into the shape the client sees.
    transactions: transfers.map((t) => {
      // true if this user was the sender
      const sent = t.fromEmail === email;
      return {
        id: t.id,
        // `cond ? a : b` (ternary): negative when sent, positive when received.
        amountAgorot: sent ? -t.amountAgorot : t.amountAgorot,
        // Show the OTHER person: the receiver if I sent it, else the sender.
        counterpartyEmail: sent ? t.toEmail : t.fromEmail,
        // A Date cannot be sent as JSON; convert it to an ISO text such as
        // "2026-11-18T10:00:00.000Z".
        createdAt: t.createdAt.toISOString(),
      };
    }),
  };
}
