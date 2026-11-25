// D111 (his picks 2026-11-25, WB-94): the bottom-right pop-up's ads, the
// kind of today (2010s-2020s), each dressed in its own look (PopUpAd.tsx):
// a clickbait box, a shop listing, a sponsored post. Real tricks, absurd
// products: miracle cures, beauty and clickbait. Each marks itself as an
// ad; prices are whole agorot (D4), shown unsigned. Every name is made up,
// and nothing is clickable but the pop-up's [X].
import { formatShekels } from '../api/money';

/** One clickbait headline; an emoji stands in for its photo. */
export type Story = { thumb: string; headline: string; source: string };

/** `look` says which fields an ad has, and how PopUpAd.tsx draws it. */
export type PopAd =
  | { look: 'clickbait'; label: string; heading: string; stories: Story[] }
  | {
      look: 'shop'; label: string; store: string; thumb: string; name: string; pitch: string;
      wasAgorot: number; nowAgorot: number; rating: string; urgency: string[]; cta: string;
    }
  | { look: 'post'; label: string; handle: string; thumb: string; caption: string; likes: string; cta: string };

export const POPUPS: PopAd[] = [
  {
    look: 'clickbait', label: 'Sponsored', heading: 'Around the web',
    stories: [
      { thumb: '🛌', headline: "Doctors hate this local man's trick for sleeping 9 hours in 6", source: 'HealthyTrendz' },
      { thumb: '🥄', headline: 'She rubbed a spoon on her elbow. Dermatologists are speechless', source: 'Glow Daily' },
      { thumb: '🥒', headline: "Pharmacists don't want you to know about this ordinary cucumber", source: 'WellnessFacts' },
    ],
  },
  {
    look: 'shop', label: 'Ad', store: 'Glowzilla Official Store', thumb: '🧴', name: 'Anti-Monday Night Cream',
    pitch: 'Clinically tested* to delay Mondays by up to 2 days. *On one Sunday.',
    wasAgorot: 39900, nowAgorot: 2990, rating: '★★★★★ 4.9 (12,408)',
    urgency: ['Only 3 left in stock!', '214 people are looking at this right now', 'Offer ends in 09:59 (every day since 2019)'],
    cta: 'Add to cart',
  },
  {
    look: 'post', label: 'Paid partnership', handle: '@totally_not_a_doctor', thumb: '🍵',
    caption: "Not a doctor, but I play one in my kitchen. This tea removes toxins, then the toxins' toxins. Code DETOX10 for 10% off!",
    likes: '48.2k likes', cta: 'Shop now',
  },
  {
    look: 'clickbait', label: 'Promoted', heading: 'You may like',
    stories: [
      { thumb: '🦶', headline: 'Do this before bed and your feet will thank you (they cannot talk)', source: 'LifeHackz' },
      { thumb: '🍌', headline: 'Stop eating bananas until you see what this man found inside one', source: 'Food Truths' },
      { thumb: '🪞', headline: 'She looked in the mirror after this serum. The mirror looked away', source: 'Beauty Tipz Daily' },
    ],
  },
  {
    look: 'shop', label: 'Ad', store: 'Totally Real Sleep Co.', thumb: '🍬', name: 'Sleep Gummies MAX',
    pitch: 'Adds 4 hours to every night. Side effects may include Tuesday.',
    wasAgorot: 24900, nowAgorot: 4990, rating: '★★★★★ 4.8 (9,876)',
    urgency: ['Only 2 left!', 'Bought 1,205 times in the last hour', 'Sale ends in 04:59 (every day since 2021)'],
    cta: 'Buy now',
  },
  {
    look: 'post', label: 'Paid partnership', handle: '@poreless_queen', thumb: '✨',
    caption: 'I put this serum on my phone and now my phone looks 10 years younger. #ad #notsponsored',
    likes: '112k likes', cta: 'Learn more',
  },
];

/** The ad the pop-up shows on its `turn`-th appearance, wrapping round. */
export function popAt(turn: number): PopAd {
  return POPUPS[turn % POPUPS.length] ?? POPUPS[0]!;
}

/** "-93%": the fake discount, from the two prices. */
export function discountText(ad: { wasAgorot: number; nowAgorot: number }): string {
  return `-${Math.round((100 * (ad.wasAgorot - ad.nowAgorot)) / ad.wasAgorot)}%`;
}

/** The line a test finds an ad by. */
export function popupTitle(ad: PopAd): string {
  if (ad.look === 'clickbait') return ad.heading;
  return ad.look === 'shop' ? ad.name : ad.handle;
}

/** Every text an ad shows, for the copy tests (copy.test.ts, parody.test.ts). */
export function popupTexts(ad: PopAd): string[] {
  if (ad.look === 'clickbait') return [ad.label, ad.heading, ...ad.stories.flatMap((s) => [s.headline, s.source])];
  if (ad.look === 'post') return [ad.label, ad.handle, ad.caption, ad.likes, ad.cta];
  const prices = [formatShekels(ad.nowAgorot), formatShekels(ad.wasAgorot), discountText(ad)];
  return [ad.label, ad.store, ad.name, ad.pitch, ad.rating, ...prices, ...ad.urgency, ad.cta];
}
