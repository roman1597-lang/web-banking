// D111: the Y2K theme's parody copy, every cliche of the dot-com bank that
// was going to "revolutionize money". Only the Y2K theme shows it.

export type Slogan = { headline: string; small: string };

/** Scrolls across the top of every page. */
export const TICKER = [
  'WELCOME TO THE FUTURE OF MONEY!!!',
  'NOW WITH 128-BIT ENCRYPTION',
  '100% Y2K COMPLIANT',
  'DISRUPTING THE PIGGY BANK SINCE 1999',
  'YOUR SHEKELS, LIVE ON THE INFORMATION SUPERHIGHWAY',
  'CLICK-AND-MORTAR BANKING FOR THE NEW MILLENNIUM',
  'e-MONEY * e-SAVINGS * e-VERYTHING',
  'SYNERGY INCLUDED AT NO EXTRA COST',
  'FASTER THAN A 56K MODEM (WHEN IT CONNECTS)',
].join('   +++   ');

/** The signed-in pages (Dashboard, Transfer) share one. */
export const SIGNED_IN: Slogan = {
  headline: 'Your money, synergized.',
  small: 'Served live from our state-of-the-art mainframe.',
};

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
]);

/** A signed-out page's slogan, by its card heading (one per page). */
export function sloganFor(heading: string): Slogan {
  return BY_HEADING.get(heading) ?? DEFAULT;
}

/** Every hit counter of 1999 was made up too. */
export const HIT_COUNT = '0001337';

export const FOOTER = {
  construction: '*** THIS PARADIGM IS UNDER CONSTRUCTION ***',
  bestViewed: 'Best viewed in Netscape Navigator 4.0 at 800x600',
  links:
    'Sign our guestbook! * Add us to your Favorites! * ' +
    '<< Prev | Revolutionary Banks WebRing | Next >>',
  credits: '(c) 1999-2001 Web Banking Online(TM) * 100% Y2K compliant * Powered by Synergy(TM)',
  disclaimer: 'A parody theme. Your actual money stays safe and boring.',
};
