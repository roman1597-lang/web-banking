// D111 (WB-79, his ask 2026-11-23): ads that act out their joke. What
// each one says after n presses, as pure functions, so CI tests pin every
// rule; AdGags.tsx draws them. Clicks drive them all, never a timer.

/** Which joke an ad acts out. */
export type Gag = 'piggy' | 'transfer' | 'queue' | 'coat' | 'confirm' | 'modem' | 'toolbar';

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

/** The man in the long coat (his ask 2026-11-25, WB-93): each press
 * shows his next deal, and the last one stays. */
export const DEALS = [
  'A designer watch!!! Nobody can say the brand. ₪20, it fell off a truck!!!',
  'A CD with 10,000 programs!!! My cousin burned it. Some even open!!!',
  'Sunglasses that see through walls!!! They do not. ₪15!!!',
  'An antenna that gets 900 channels!!! All 900 show the same weather!!!',
  'Beachfront land!!! The beach is in front of it. Also on top of it!!!',
  'That is everything!!! The watch, by the way, was yours. Check your wrist!!!',
];

export function dealText(presses: number): string {
  if (presses === 0) return 'A man opens his long coat. It is full of deals!!!';
  return DEALS[Math.min(presses, DEALS.length) - 1] ?? DEALS[0]!;
}

/** Each BOOST slows the modem one step; the pigeon is as slow as it gets
 * (WB-91). */
export const MODEM_SPEEDS = ['56k', '28.8k', '14.4k', '9600 baud', '2400 baud', '300 baud', 'a carrier pigeon'];

export function modemSpeed(boosts: number): string {
  return MODEM_SPEEDS[Math.min(boosts, MODEM_SPEEDS.length - 1)] ?? 'a carrier pigeon';
}

export function modemText(boosts: number): string {
  if (boosts === 0) return 'Your modem: 56k. Press BOOST to double it!!!';
  return `Boosted ${boosts}x!!! Your modem: ${modemSpeed(boosts)}!!!`;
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

/** The Confirm pop-up's [X] asks these in turn; the 3rd "Yes" closes it. */
export const CLOSE_ASKS = [
  'ARE YOU SURE you want to close this ad?!?',
  'Are you SURE you are sure?!? This ad has FEELINGS!!!',
  'FINAL ANSWER?!? Closed ads go to ad heaven!!!',
];
