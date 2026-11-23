// D111 (WB-79, his ask 2026-11-23): ads that act out their joke. What
// each one says after n presses, as pure functions, so CI tests pin every
// rule; AdGags.tsx draws them. Clicks drive them all, never a timer.

/** Which joke an ad acts out. */
export type Gag = 'piggy' | 'transfer' | 'queue' | 'retry' | 'confirm';

/** The piggy pays out on the 3rd punch, and every punch has a fee. */
export function piggyText(punches: number): string {
  if (punches === 0) return 'Three punches win a prize.*';
  if (punches < 3) return `${punches} of 3. The piggy felt that.`;
  return `You won an expired PDA voucher. Fee: ₪2.50 x ${punches}.`;
}

/** Instant transfers, measured in business days and kept in whole tenths
 * of a day, as money is kept in agorot (D4): float tenths never reach 0.
 * Each "Make it instant" buys one tenth, for one more fee. */
export const TRANSFER_TENTHS = 50;

export function transferText(fees: number): string {
  const left = Math.max(0, TRANSFER_TENTHS - fees);
  if (left === 0) return `Arrived. Instant fees paid: ${fees}.`;
  return `${(left / 10).toFixed(1)} business days left. Instant fees paid: ${fees}.`;
}

const HOLD_LINES = [
  'Your call is important to us.',
  'Pressing 1 is important to us too.',
  'A human was free. We fixed that.',
  'Estimated wait: one fiscal quarter.',
];

/** Each press of 1 for a human moves you 2 places back. */
export function queueText(presses: number): string {
  return `You are number ${7 + 2 * presses} in the queue. ${HOLD_LINES[presses % HOLD_LINES.length]}`;
}

const ERRORS = [
  'Error 402: Payment required to retry.',
  'Error 409: Your savings conflict with our fees.',
  "Error 418: I'm a teapot. Still no savings.",
  'Error 503: Savings unavailable since 1999.',
];

/** Retry never finds the savings: each try brings the next error. */
export function retryText(tries: number): string {
  if (tries === 0) return 'Would you like to buy some?';
  return `${ERRORS[(tries - 1) % ERRORS.length]} (try ${tries})`;
}

/** The Confirm pop-up's [X] asks these in turn; the 3rd "Yes" closes it. */
export const CLOSE_ASKS = [
  'Are you sure you want to close this ad?',
  'Are you sure you are sure? This ad has feelings.',
  'Final answer? Closed ads are not covered by deposit insurance.',
];
