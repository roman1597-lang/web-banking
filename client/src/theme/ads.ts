// D111: the Y2K theme's parody ads, the banner economy of 1999. Every
// product is made up, and nothing links anywhere.

export type Ad = { title: string; body: string; cta: string; piggy?: boolean };

// A Map, not an object literal, for the same reason as slogans.ts: an
// object would also answer for inherited keys such as "constructor".
const BANNERS = new Map<string, Ad>([
  ['Log in', {
    title: 'PUNCH THE PIGGY, WIN A PDA!!!',
    body: 'Hit the piggy bank 3 times and WIN!*',
    cta: 'PUNCH NOW',
    piggy: true,
  }],
  ['Create your account', {
    title: 'FREE e-MAIL WITH EVERY e-ACCOUNT!',
    body: '2 MB of storage. That is 1,400 e-mails!',
    cta: 'SIGN ME UP',
  }],
  ['Enter your passcode', {
    title: 'TIRED OF WAITING FOR E-MAIL?',
    body: 'Upgrade to 128k ISDN. Feel the speed!',
    cta: 'GO FAST',
  }],
  ['Dashboard', {
    title: 'YOUR SHEKELS ARE LONELY',
    body: 'Meet other shekels in your area!',
    cta: 'CLICK HERE',
  }],
  ['Send money', {
    title: 'REFINANCE WITH STOCK OPTIONS!',
    body: 'Mortgage your house in DOTCM shares. What could go wrong?',
    cta: 'APPLY NOW',
  }],
]);

const FOR_RENT: Ad = {
  title: 'THIS SPACE FOR RENT',
  body: 'Reach 10,000,000 eyeballs a day!',
  cta: 'BUY THIS AD',
};

/** The 468x60 banner of a page, by its heading or page name. */
export function bannerFor(page: string): Ad {
  return BANNERS.get(page) ?? FOR_RENT;
}

/** The two 120x600 skyscrapers, left then right. */
export const SKYSCRAPERS: Ad[] = [
  {
    title: 'MAKE ₪10,000 A WEEK FROM HOME!!!',
    body: 'No skills! No experience! No idea how! Ask me how.',
    cta: 'ASK ME HOW',
  },
  {
    title: 'IS YOUR MONEY Y2K READY?',
    body: 'Our survival kit: canned beans, 40 floppy disks and a candle.',
    cta: 'ORDER NOW',
  },
];

/** The pop-up window in the corner; its [X] closes it until the next page. */
export const POPUP = {
  window: 'FREE DOWNLOAD!!!',
  title: 'Flying Shekels 3D Screensaver',
  body: 'Watch your money fly away in 256 colors! Only 48 MB (2 days on 56k).',
  cta: 'DOWNLOAD NOW',
};
