// D111: the Y2K theme's parody ads. Only the banner jokes about the bank
// (his pick 2026-11-25, WB-91): satire of the "revolutionary" bank, dry and
// specific since WB-79 (fees, fine print, consent, loyalty, hype). Every
// other ad is loud parody of 1999 web junk. Five ads act out their joke
// (gags.ts). Every product is made up, and nothing links anywhere.
import type { Gag } from './gags';

export type Ad = { title: string; body: string; cta: string; gag?: Gag; window?: string };

const ad = (title: string, body: string, cta: string): Ad => ({ title, body, cta });
/** An ad whose body acts out its joke (AdGags.tsx) instead of a text. */
const acts = (title: string, gag: Gag): Ad => ({ title, body: '', cta: '', gag });

/** The banner's pool, one ad per turn: the only bank satire left. */
export const BANNERS: Ad[] = [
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
];

/** The skyscrapers' pool: 1999 web junk, shouted. Even length, so the
 * two skyscrapers never meet (TOWER_STARTS). */
export const TOWERS: Ad[] = [
  ad('FREE CURSORS!!!', '10,000 animated cursors!!! Your mouse becomes a dancing hamster. It cannot be undone!!!', 'GIMME 10,000'),
  ad('VIRTUAL PET 2000!!!', 'It needs feeding every 4 minutes!!! Forever!!! Never go on holiday again!!!', 'ADOPT NOW'),
  ad('THE WHOLE INTERNET ON CD-ROM!!!', 'All 600 websites on 3 discs!!! Updated never!!!', 'ORDER 3 DISCS'),
  ad('MIDI JUKEBOX!!!', '1,000 songs that all sound like a doorbell!!! They play on every page at once!!!', 'PLAY ALL'),
  ad('LIVE COFFEE CAM!!!', 'A real coffee pot, live, 24/7!!! New photo every 6 hours!!! Still coffee!!!', 'WATCH LIVE'),
  ad('MAKE YOUR OWN HOMEPAGE!!!', '40 blinking GIFs, free!!! Plus a guestbook nobody signs!!!', 'BUILD IT'),
  ad('HIT COUNTER BOOSTER!!!', '1,000 new visitors a day!!! All of them are you, pressing Refresh!!!', 'BOOST ME'),
  ad('IS YOUR TOASTER Y2K READY?!?', 'At midnight it may toast in reverse!!! Our patch: one floppy, ₪49.90!!!', 'PATCH IT'),
];

/** Every banner and skyscraper ad. */
export const ADS = [...BANNERS, ...TOWERS];

/** The pop-up's own pool, shouted too: the Error and Confirm windows act first. */
export const POPUPS: Ad[] = [
  { ...acts('ERROR 404: FUN NOT FOUND!!!', 'retry'), window: 'Error' },
  { ...ad('CLOSING ADS TAKES CONFIRMING!!!', 'Every [X] is double-checked!!! Then triple-checked!!!', 'UNDERSTOOD'), gag: 'confirm', window: 'Confirm' },
  ad('FLYING WAFFLES 3D SCREENSAVER!!!', 'Breakfast flies across your screen in 256 colors!!! Only 48 MB (2 days on 56k)!!!', 'DOWNLOAD'),
  ad('YOU HAVE (1) NEW E-CARD!!!', 'Someone out there likes you!!! Who? Install our 9 MB viewer to find out!!!', 'OPEN IT'),
  ad('DOWNLOAD MORE RAM!!!', 'Your computer gets 64 MB faster!!! Legal, says our lawyer!!! He is our CEO!!!', 'GET RAM'),
  ad('QUICK SURVEY!!!', 'How did you like our last pop-up?!? Rate it from 1 to 5 pop-ups!!!', 'RATE IT'),
];

/** The ad `turn` steps of `stride` after `start`, wrapping round the pool. */
export function adAt(pool: Ad[], start: number, turn: number, stride = 1): Ad {
  return pool[(start + turn * stride) % pool.length] ?? pool[0]!;
}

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
