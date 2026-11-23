// D111: the Y2K theme's parody copy, every cliche of the dot-com bank that
// was going to "revolutionize money". Only the Y2K theme shows it. Every
// name and ticker symbol is made up.

export type Slogan = { headline: string; small: string };

const strip = (items: string[]) => items.join('   +++   ');

/** Scrolls left across the top of every page. */
export const TICKER = strip([
  'WELCOME TO THE FUTURE OF MONEY!!!',
  'NOW WITH 128-BIT ENCRYPTION',
  '100% Y2K COMPLIANT',
  'DISRUPTING THE PIGGY BANK SINCE 1999',
  'YOUR SHEKELS, LIVE ON THE INFORMATION SUPERHIGHWAY',
  'CLICK-AND-MORTAR BANKING FOR THE NEW MILLENNIUM',
  'e-MONEY * e-SAVINGS * e-VERYTHING',
  'SYNERGY INCLUDED AT NO EXTRA COST',
  'FASTER THAN A 56K MODEM (WHEN IT CONNECTS)',
  'FROM BRICKS TO CLICKS',
  'THE NEW ECONOMY HAS NO RECESSIONS',
  'FIRST-MOVER ADVANTAGE: WE MOVED FIRST',
  '10,000,000 EYEBALLS SERVED DAILY',
  'PROFITS EXPECTED BY Q3 2003 (PROBABLY)',
]);

/** Scrolls right, below it: totally real e-stock quotes. */
export const STOCKS = strip([
  'eSHKL 1,337.00 ▲ +4,000%',
  'SYNRG 777.77 ▲ +900%',
  'iPIGY 88.88 ▲ +2,000%',
  'DOTCM 0.01 ▼ -99% (BUY THE DIP!!!)',
  'BURN RATE ▲ ALSO UP',
  'P/E RATIO: N/A (NO E YET)',
]);

export const WELCOME = '~*~ WeLcOmE tO tHe FuTuRe Of MoNeY ~*~';
export const PRIZE = 'CONGRATULATIONS!!! You are our 1,000,000th visitor!!! (So is everyone else.)';
export const LOADING = 'Loading the e-Revolution... 99%';
export const FINE_PRINT =
  '*Terms and conditions apply. Conditions and terms also apply. Void where sensible.';

const DEFAULT: Slogan = {
  headline: 'The bank of tomorrow, today!',
  small: 'Paradigm shift in progress. Please hold.',
};

// A Map, not an object literal: an object would also "have" the keys it
// inherits ("constructor", "toString"), and a lookup would return those.
const BY_HEADING = new Map<string, Slogan>([
  ['Log in', {
    headline: 'Log on to the e-Revolution!',
    small: 'Members only. Very exclusive. Very dot-com.',
  }],
  ['Create your account', {
    headline: 'Join 1,000,000+ visionaries banking at the speed of light!*',
    small: '*Visionary count taken from our business plan.',
  }],
  ['Enter your passcode', {
    headline: 'Your passcode is surfing the information superhighway!',
    small: 'Check your e-mail. Allow 3-5 business seconds for delivery.',
  }],
  ['Dashboard', {
    headline: 'Your money, synergized.',
    small: 'Served live from our state-of-the-art mainframe.',
  }],
  ['Send money', {
    headline: 'Beam your shekels through cyberspace!',
    small: 'Transfers travel at up to 56 kbps. Please do not pick up the phone.',
  }],
]);

/** A page's slogan, by its heading (one per page). */
export function sloganFor(heading: string): Slogan {
  return BY_HEADING.get(heading) ?? DEFAULT;
}

export const MISSION =
  'Our mission: to leverage best-of-breed, end-to-end, mission-critical ' +
  'e-solutions that empower B2B2C synergy across the New Economy, going forward.';

/** 88x31 web badges, the 1999 way to prove a site was cool. */
export const BADGES = [
  'COOL SITE OF THE DAY',
  "BEST OF THE WEB '99",
  'Y2K OK',
  '100% e-READY',
  'HTML 3.2 VALID*',
  'NOW WITH JAVA!',
  '56K OPTIMIZED',
  'MADE WITH NOTEPAD',
  'GET e-RICH NOW',
  'PUSH TECH INSIDE',
];

/** Every hit counter of 1999 was made up too. */
export const HIT_COUNT = '0001337';

export const FOOTER = {
  construction: '*** THIS PARADIGM IS UNDER CONSTRUCTION ***',
  counterNote: '(since the last crash)',
  bestViewed: 'Best viewed in Netscape Navigator 4.0 at 800x600 with 256 colors',
  versions: '[ Frames | No frames | Text only | WAP version for your cell phone ]',
  links:
    'Sign our guestbook! * Add us to your Favorites! * ' +
    '<< Prev | Revolutionary Banks WebRing | Next >>',
  updated: 'Last updated: 31/12/1999 23:59. Y2K countdown: 0 days. WE SURVIVED!!!',
  press: '"Revolutionary!" - our own press release',
  credits:
    "(c) 1999-2001 Web Banking Online(TM). All rights reserved. All lefts too. " +
    "Site designed by the CEO's nephew.",
  disclaimer: 'A parody theme. Your actual money stays safe and boring.',
};
