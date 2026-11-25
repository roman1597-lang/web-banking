// D111: the Y2K theme's sponsored content inside the pages: a "presented
// by" line, a native ad in each card, a balance sponsor and a coupon (the
// cookie notice gave way to the scam pop-up, scams.ts, WB-83). Loud parody
// of 1999 web junk since WB-91 (his pick 2026-11-25): only the banner jokes
// about the bank. Every company is made up. No ad sits inside the balance
// or the transaction table, and none is written like a signed ₪ amount,
// so no ad can pass for money.
import type { Ad } from './ads';

export const PRESENTED_BY = 'presented by SYNERGEX(TM)!!! WE SYNERGIZE YOUR SYNERGIES!!!';

// A Map, as in ads.ts: an object would also answer for "constructor".
const NATIVE = new Map<string, Ad>([
  ['Log in', {
    title: 'FORGOT YOUR PASSWORD?!?',
    body: 'So did we!!! PasswordPal 98 writes ALL your passwords on ONE handy sticky note!!!',
    cta: 'Remember less',
  }],
  ['Create your account', {
    title: 'WHY SIGN UP ONLY ONCE?!?',
    body: 'Premium members sign up AGAIN every month!!! For a monthly price!!!',
    cta: 'Go Premium',
  }],
  ['Enter your passcode', {
    title: 'SIX DIGITS: THE COLOGNE!!!',
    body: 'This passcode is brought to you by Six Digits!!! Smell SECURE!!!',
    cta: 'Sniff a sample',
  }],
  ['Dashboard', {
    title: 'CUSTOMERS WHO VIEWED THIS PAGE ALSO BOUGHT!!!',
    body: 'A mouse pad, a second mouse pad, and a stand for the mouse pads!!!',
    cta: 'See all 3 items',
  }],
  ['Send money', {
    title: 'SEND THIS PAGE TO 10 FRIENDS!!!',
    body: 'Or your keyboard loses its vowels at midnight!!! A chain letter proved it!!!',
    cta: 'Forward to 10',
  }],
]);

const NATIVE_DEFAULT: Ad = {
  title: 'YOUR AD COULD BE HERE!!!',
  body: 'Instead, it is THIS one!!!',
  cta: 'Advertise with us',
};

/** A page's native ad, by its heading or page name. */
export function nativeFor(page: string): Ad {
  return NATIVE.get(page) ?? NATIVE_DEFAULT;
}

export const BALANCE_SPONSOR =
  'The number above is brought to you by CALCU-WATCH 2000(TM)!!! A calculator on your wrist!!! Buttons sold separately!!!';

export const COUPON = {
  title: 'CLIP & SAVE!!!',
  body: '10% off your next 3.5-inch floppy disk!!! Valid until it meets a magnet!!!',
};
