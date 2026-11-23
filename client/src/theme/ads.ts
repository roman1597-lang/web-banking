// D111: the Y2K theme's parody ads: satire of the "revolutionary" bank,
// 1999 edition. Dry and specific since WB-79 (his ask, 2026-11-23): fees,
// fine print, consent, loyalty schemes and hype; five ads act out their
// joke (gags.ts). Every product is made up, and nothing links anywhere.
import type { Gag } from './gags';

export type Ad = { title: string; body: string; cta: string; gag?: Gag; window?: string };

const ad = (title: string, body: string, cta: string): Ad => ({ title, body, cta });
/** An ad whose body acts out its joke (AdGags.tsx) instead of a text. */
const acts = (title: string, gag: Gag): Ad => ({ title, body: '', cta: '', gag });

/** The pool banners and skyscrapers walk through, one ad per turn. */
export const ADS: Ad[] = [
  acts('Punch the piggy, win a prize', 'piggy'),
  ad('This space for rent', 'Reach 10,000,000 eyeballs a day. Eyeballs self-reported.', 'Rent it'),
  ad('Free checking*', '*Checking is free. Looking at your balance is ₪3 a look.', 'Sign up free*'),
  ad('Loyalty rewards', 'Earn 1 point per ₪10,000. At 1,000,000 points: a pen, chained to a desk.', 'Join'),
  acts('Your call is important to us', 'queue'),
  acts('Instant transfers', 'transfer'),
  ad('We value your privacy', 'Enough to sell it to 400 partners, at full price.', 'I agree'),
  ad('Overdraft Protection(TM)', 'We protect you from each overdraft by charging you for it.', 'Protect me'),
  ad('Money-back guarantee', 'Your money is guaranteed to come back. To us.', 'Guarantee it'),
  ad('Now with artificial intelligence', 'A man named Avi reads every transfer. He reads fast.', 'Meet Avi'),
  ad('Paperless e-statements', 'We e-mail you a scan of a fax of your printed statement.', 'Go paperless'),
  ad('You are pre-approved', 'You did not apply. We approved you anyway, at 39.9% APR.', 'Accept'),
  ad('The Platinum Diamond Titanium card', 'The same card, heavier. Annual fee: disclosed in person, in 2003.', 'Upgrade'),
  ad('Introducing the fee fee', 'A small fee for the service of charging you fees.', 'Learn more'),
  ad('We updated our terms', 'Continuing to breathe means you accept them.', 'Keep breathing'),
  ad('Customer satisfaction: 100%', 'Survey of 1 customer: the CEO.', 'Be satisfied'),
  ad('Too big to fail(TM)', 'We are too big to fail. You are not.', 'Bail us out'),
  ad('Branch closing sale', 'Everything must go: chairs, pens on chains, the manager.', 'Shop'),
  ad('Early retirement calculator', 'Your result: no.', 'Recalculate'),
  ad('Dividend reinvestment', 'We reinvest your dividends in our bonuses.', 'Reinvest'),
  ad('"I put my house in DOTCM"', 'Now I live in the server room. It is warm. - a satisfied customer', 'Be like him'),
  ad('Work from home', 'Make ₪10,000 a week. No skills, no experience, no idea how.', 'Ask me how'),
  ad('Refinance with stock options', 'Mortgage your house in DOTCM shares. What could go wrong?', 'Apply'),
  ad('Is your money Y2K ready?', 'Our survival kit: canned beans, 40 floppy disks and a candle.', 'Order'),
];

/** The pop-up's own pool: the Error and Confirm windows act first. */
export const POPUPS: Ad[] = [
  { ...acts('Error 404: Savings not found', 'retry'), window: 'Error' },
  { ...ad('Closing ads takes confirming', 'Every [X] is double-checked. Then triple-checked.', 'Understood'), gag: 'confirm', window: 'Confirm' },
  ad('Flying Shekels 3D screensaver', 'Watch your money fly away in 256 colors. Only 48 MB (2 days on 56k).', 'Download'),
  ad('You have (1) new fee', 'Opening it costs a fee. So did this notice.', 'Open my fee'),
  ad('Download more money', 'Like more RAM, but for shekels. Legal, says our lawyer, who is our CEO.', 'Download'),
  ad('Quick survey', 'How did you like our last pop-up? Rate it from 1 to 5 pop-ups.', 'Rate it'),
];

/** The ad `turn` steps of `stride` after `start`, wrapping round the pool. */
export function adAt(pool: Ad[], start: number, turn: number, stride = 1): Ad {
  return pool[(start + turn * stride) % pool.length] ?? pool[0]!;
}

/** Banners walk the first 16 ads, skyscrapers the last 8: a banner never
 * shows what a skyscraper shows. */
export const BANNERS = ADS.slice(0, 16);
export const TOWERS = ADS.slice(16);

// A Map, not an object literal, for the same reason as slogans.ts: an
// object would also answer for inherited keys such as "constructor".
const PAGE_START = new Map<string, number>([
  ['Log in', 0],
  ['Create your account', 2],
  ['Enter your passcode', 3],
  ['Dashboard', 4],
  ['Send money', 5],
]);

/** Where a page's banner starts in BANNERS, by its heading or page name;
 * any other page starts at "This space for rent". */
export function bannerStart(page: string): number {
  return PAGE_START.get(page) ?? 1;
}

export const bannerFor = (page: string): Ad => adAt(BANNERS, bannerStart(page), 0);

/** The skyscrapers, left then right, in TOWERS. Left starts at an even
 * place, right at an odd one, and both step by 2 (TOWER_STRIDE): they
 * never show the same ad, however their closes fall. */
export const TOWER_STARTS = [6, 7];
export const TOWER_STRIDE = 2;

/** What the returning pop-up says about the ads closed on this page. */
export function closedNote(closes: number): string {
  if (closes === 0) return '';
  if (closes === 1) return 'You closed 1 ad. Bold move.';
  if (closes < 5) return `You closed ${closes} ads. Our ad team is worried.`;
  return `You closed ${closes} ads. Each close now costs ₪0.99.* (*It does not. Yet.)`;
}
