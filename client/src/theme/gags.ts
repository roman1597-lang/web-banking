// D111 (WB-79, his ask 2026-11-23): ads that act out their joke. What
// each one says after n presses, as pure functions, so CI tests pin every
// rule; AdGags.tsx draws them. Clicks drive them all, never a timer.

/** Which joke an ad acts out. */
export type Gag = 'piggy' | 'transfer' | 'queue' | 'toolbar';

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

/** Each toolbar takes a fifth of the page: at five, no website is left
 * (WB-91). Whole percents, as money is whole agorot (D4). */
export const TOOLBARS_MAX = 5;

export function toolbarText(installed: number): string {
  if (installed === 0) return 'Adds 1 handy toolbar to your browser!!!';
  const left = Math.max(0, 100 - (100 / TOOLBARS_MAX) * installed);
  if (left === 0) return `${installed} toolbars!!! The website is gone. Enjoy the toolbars!!!`;
  return `${installed} toolbar${installed === 1 ? '' : 's'} installed!!! Website left: ${left}%!!!`;
}
