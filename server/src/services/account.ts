// The dashboard data (spec `getAccount`, rows 3b, 3c, 5c): the balance and
// the last 10 transfers, newest first (D10), each signed for the viewer:
// -1050 when the viewer sent it, +1050 when the viewer received it (D37).
// `services/` holds the business rules; routes only call these functions.
// `../app` = up one folder, to src/app.ts. `import type` = type-only.
import type { Deps } from '../app';
// ApiError = our error class with an HTTP status and a code.
import { ApiError } from '../errors';
import { RECENT_TRANSACTIONS } from '../limits';
import { hasEnded } from './demo';

// No return type is written: TypeScript infers it from the `return` below
// (an object with email, phone, balance and transactions).
// `async` = the function waits on the store and returns a Promise.
// `Pick<Deps, ...>` = only these two of the bundle: the assistant's tools
// call this too, with no more than it uses.
export async function getAccount(
  deps: Pick<Deps, 'store' | 'clock'>,
  email: string,
) {
  // `await` pauses until the store finishes reading the account.
  const account = await deps.store.getAccount(email);
  // `?.` stops safely if `account` is undefined. The condition is true when
  // the account is missing, unverified, or has no phone. (Checking
  // `!account.phone` also tells TypeScript that `phone` is a string below.)
  // `!` = not, `||` = or. An ended demo that MongoDB has not deleted yet
  // counts as gone too (WB-164).
  if (
    !account?.verified ||
    !account.phone ||
    hasEnded(account, deps.clock.now())
  ) {
    // `throw` stops this function and sends the error to the error handler.
    throw new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.');
  }
  // The newest transfers involving this user.
  const transfers = await deps.store.recentTransfers(
    email,
    RECENT_TRANSACTIONS,
  );
  // `return` sends the dashboard object back to the route.
  return {
    email,
    phone: account.phone,
    balanceAgorot: account.balanceAgorot,
    // D125: true only for a demo account; `=== true` turns a missing flag
    // (every real account) into false.
    demo: account.demo === true,
    // `.map` turns each stored Transfer into the shape the client sees.
    transactions: transfers.map((t) => {
      // true if this user was the sender. `===` = exact equality.
      const sent = t.fromEmail === email;
      return {
        id: t.id,
        // `cond ? a : b` (ternary): negative when sent, positive when received.
        // The leading `-` flips the sign of a number.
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
