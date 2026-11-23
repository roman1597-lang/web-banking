// D111: the Y2K theme's parody ads: satire of the "revolutionary" bank,
// 1999 edition. Every product is made up, and nothing links anywhere.

export type Ad = { title: string; body: string; cta: string; piggy?: boolean; window?: string };

const ad = (title: string, body: string, cta: string): Ad => ({ title, body, cta });

/** The pool banners and skyscrapers walk through, one ad per turn. */
export const ADS: Ad[] = [
  { ...ad('PUNCH THE PIGGY, WIN A PDA!!!', 'Hit the piggy bank 3 times and WIN!*', 'PUNCH NOW'), piggy: true },
  ad('THIS SPACE FOR RENT', 'Reach 10,000,000 eyeballs a day!', 'BUY THIS AD'),
  ad('FREE CHECKING!*', '*Free: ₪49.90 a month, plus ₪3 each time you check.', 'SIGN UP FREE*'),
  ad('TIRED OF WAITING FOR E-MAIL?', 'Upgrade to 128k ISDN. Feel the speed!', 'GO FAST'),
  ad('YOUR SHEKELS ARE LONELY', 'Meet other shekels in your area!', 'CLICK HERE'),
  ad('REFINANCE WITH STOCK OPTIONS!', 'Mortgage your house in DOTCM shares. What could go wrong?', 'APPLY NOW'),
  ad('THE PLATINUM DIAMOND TITANIUM CARD', 'The same card, only heavier. Annual fee: yes.', 'UPGRADE ME'),
  ad('YOUR CALL IS IMPORTANT TO US', 'Please hold for 3-5 business weeks. Enjoy this MIDI.', 'KEEP HOLDING'),
  ad('WE VALUE YOUR PRIVACY', 'So much that we sell it to 400 partners, at a premium.', 'I AGREE'),
  ad('OVERDRAFT PROTECTION(TM)', 'We protect you from overdrafts by charging you for them.', 'PROTECT ME'),
  ad('MONEY-BACK GUARANTEE', 'We guarantee your money goes back. To us.', 'GUARANTEE IT'),
  ad('NOW WITH ARTIFICIAL INTELLIGENCE', 'A guy named Avi reads every transfer. He is very smart.', 'MEET AVI'),
  ad('REVOLUTIONARY e-STATEMENTS', 'We e-mail you a scan of a fax of your statement.', 'GO PAPERLESS'),
  ad('LOAN APPROVED!!!', 'You did not apply. We approved it anyway. 39.9% APR.', 'TAKE THE MONEY'),
  ad('INSTANT TRANSFERS', 'Instant as in 3-5 business days, starting instantly.', 'TRANSFER NOW'),
  ad('REWARDS PROGRAM', 'Spend ₪10,000, earn 1 point. 1,000,000 points: a branded pen.', 'JOIN NOW'),
  ad('TOO BIG TO FAIL(TM)', 'We are too big to fail. You are not.', 'BAIL US OUT'),
  ad('BRANCH CLOSING SALE', 'Everything must go: chairs, pens on chains, the manager.', 'SHOP NOW'),
  ad('CUSTOMER SATISFACTION: 100%', 'Survey of 1 customer: the CEO.', 'BE SATISFIED'),
  ad('NEW: THE FEE FEE', 'A small fee for the service of charging you fees.', 'PAY THE FEE'),
  ad('EARLY RETIREMENT CALCULATOR', 'Your result: no.', 'TRY AGAIN'),
  ad('"I PUT MY HOUSE IN DOTCM"', 'Now I live in the server room. It is warm. - A satisfied customer', 'BE LIKE HIM'),
  ad('MAKE ₪10,000 A WEEK FROM HOME!!!', 'No skills! No experience! No idea how! Ask me how.', 'ASK ME HOW'),
  ad('IS YOUR MONEY Y2K READY?', 'Our survival kit: canned beans, 40 floppy disks and a candle.', 'ORDER NOW'),
];

/** The pop-up's own pool. */
export const POPUPS: Ad[] = [
  ad('Flying Shekels 3D Screensaver', 'Watch your money fly away in 256 colors! Only 48 MB (2 days on 56k).', 'DOWNLOAD NOW'),
  ad('YOU HAVE (1) NEW FEE', 'Click to see what it costs to read it.', 'READ MY FEE'),
  ad('DOWNLOAD MORE MONEY', 'Like more RAM, but for shekels. 100% legit.', 'DOWNLOAD $$$'),
  ad('QUICK SURVEY', 'How did you like our last pop-up? Rate it from 1 to 5 pop-ups.', 'RATE IT'),
  ad('ARE YOU SURE YOU WANT TO CLOSE THIS AD?', 'Closing ads now costs ₪0.99. Kidding. Or are we?', 'KEEP THE AD'),
  { ...ad('Error 404: Savings not found', 'Would you like to buy some?', 'BUY SAVINGS'), window: 'Error' },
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
 * any other page starts at "THIS SPACE FOR RENT". */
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
