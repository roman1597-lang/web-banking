// D111: the Y2K theme's sponsored content inside the pages: a "presented
// by" line, a native ad in each card, a balance sponsor, a coupon and a
// cookie notice. Satire of how banks sell to you; every company is made
// up. No ad sits inside the balance or the transaction table, and none is
// written like a signed ₪ amount, so no ad can pass for money.
import type { Ad } from './ads';

export const PRESENTED_BY = 'presented by Synergex(TM): we synergize your synergies';

// A Map, as in ads.ts: an object would also answer for "constructor".
const NATIVE = new Map<string, Ad>([
  ['Log in', {
    title: 'FORGOT YOUR PASSWORD?',
    body: 'So did we. PasswordPal 98 writes all your passwords on one handy sticky note.',
    cta: 'Remember less',
  }],
  ['Create your account', {
    title: 'WHY SIGN UP ONLY ONCE?',
    body: 'Premium members sign up again every month, for a monthly fee.',
    cta: 'Go Premium',
  }],
  ['Enter your passcode', {
    title: 'SIX DIGITS, THE COLOGNE',
    body: 'This passcode is brought to you by Six Digits. Smell secure.',
    cta: 'Sniff a sample',
  }],
  ['Dashboard', {
    title: 'CUSTOMERS WHO SENT MONEY ALSO BOUGHT',
    body: 'Debt, regret, and a second, smaller debt to keep the first one company.',
    cta: 'See all 3 items',
  }],
  ['Send money', {
    title: 'SENDING MONEY? SEND MORE!',
    body: 'Every 10th transfer is free.* *Every 10th transfer is not free.',
    cta: 'Send more',
  }],
]);

const NATIVE_DEFAULT: Ad = {
  title: 'YOUR AD COULD BE HERE',
  body: 'Instead, it is this one.',
  cta: 'Advertise with us',
};

/** A page's native ad, by its heading or page name. */
export function nativeFor(page: string): Ad {
  return NATIVE.get(page) ?? NATIVE_DEFAULT;
}

export const BALANCE_SPONSOR = 'Your balance is brought to you by FeeFiFoFund(TM). Fees not shown.';

export const COUPON = {
  title: 'CLIP & SAVE',
  body: '10% off your next overdraft. Valid until you need it. Not valid with money.',
};

/** The cookie notice: each comeback asks again, a little worse. */
export const COOKIE_LINES = [
  'This site uses cookies. Also biscuits, crackers and a small slice of your balance.',
  'We noticed you accepted. Please accept again, for quality purposes.',
  'Our 400 partners also need you to accept. One at a time.',
];
