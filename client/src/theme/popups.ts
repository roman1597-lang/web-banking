// D111 (his picks 2026-11-25, WB-94, WB-101): the bottom-right pop-up's
// ads, the kind of today (2010s-2020s), drawn by PopUpLooks.tsx. Since WB-101
// each has a layout of its own and the hook real clickbait uses: a
// spotlight story with a red circle, a 2x2 grid of photos, a fake video,
// a before/after split, and two shop ads, one with a stamp, one with a
// flash-sale bar. Miracle cures, beauty and clickbait. Each marks itself
// as an ad; prices are whole agorot (D4), shown unsigned. Every name is
// made up, and nothing is clickable but the pop-up's [X].
import { formatShekels } from '../api/money';

/** One photo of the 2x2 grid; an emoji stands in for the photo. */
export type Tile = { thumb: string; headline: string; badge: string };

/** One half of a before/after split. */
export type Side = { thumb: string; label: string };

/** `look` says which fields an ad has, and how PopUpLooks.tsx draws it. */
export type PopAd =
  | { look: 'spotlight'; label: string; thumb: string; sticker: string; counter: string; headline: string; tease: string; source: string }
  | { look: 'grid'; label: string; heading: string; tiles: Tile[] }
  | { look: 'video'; label: string; handle: string; thumb: string; duration: string; views: string; headline: string; caption: string }
  | { look: 'beforeAfter'; label: string; handle: string; before: Side; after: Side; likes: string; caption: string; fine: string }
  | {
      look: 'shop'; sale: 'stamp' | 'flash'; label: string; store: string; thumb: string; name: string; pitch: string;
      wasAgorot: number; nowAgorot: number; rating: string; sticker: string; urgency: string[]; cta: string;
    };

export const POPUPS: PopAd[] = [
  {
    look: 'spotlight', label: 'Sponsored', thumb: '🥒', sticker: 'SHOCKING', counter: '1 of 37',
    headline: 'PHARMACISTS HATE THIS ORDINARY CUCUMBER', tease: "You won't believe what #4 does to your knees",
    source: 'WellnessFacts',
  },
  {
    look: 'shop', sale: 'stamp', label: 'Ad', store: 'Glowzilla Official Store', thumb: '🧴', name: 'Anti-Monday Night Cream',
    pitch: 'Clinically tested* to delay Mondays by up to 2 days. *On one Sunday.',
    wasAgorot: 39900, nowAgorot: 2990, rating: '★★★★★ 4.9 (12,408)', sticker: 'SOLD OUT SOON',
    urgency: ['Only 3 left in stock!', '214 people are looking at this right now', 'Offer ends in 09:59 (every day since 2019)'],
    cta: 'Add to cart',
  },
  {
    look: 'video', label: 'Paid partnership', handle: '@totally_not_a_doctor', thumb: '🍵', duration: '0:47',
    views: '2.4M views, 3 hours ago', headline: "WATCH BEFORE IT'S DELETED",
    caption: "Not a doctor, but I play one in my kitchen. This tea removes toxins, then the toxins' toxins. Code DETOX10 for 10% off!",
  },
  {
    look: 'grid', label: 'Promoted', heading: 'Trending in your area',
    tiles: [
      { thumb: '🛌', headline: 'His trick: 9 hours of sleep in 6', badge: '#1' },
      { thumb: '🥄', headline: 'She rubbed a spoon on her elbow', badge: '#2' },
      { thumb: '🍌', headline: 'What he found inside this banana', badge: '#3 WILL SHOCK YOU' },
      { thumb: '🦶', headline: 'Your feet will thank you (they cannot talk)', badge: '#4' },
    ],
  },
  {
    look: 'shop', sale: 'flash', label: 'Ad', store: 'Totally Real Sleep Co.', thumb: '🍬', name: 'Sleep Gummies MAX',
    pitch: 'Adds 4 hours to every night. Side effects may include Tuesday.',
    wasAgorot: 24900, nowAgorot: 4990, rating: '★★★★★ 4.8 (9,876)', sticker: 'FLASH SALE',
    urgency: ['Only 2 left!', 'Bought 1,205 times in the last hour', 'Sale ends in 04:59 (every day since 2021)'],
    cta: 'Buy now',
  },
  {
    look: 'beforeAfter', label: 'Paid partnership', handle: '@poreless_queen',
    before: { thumb: '😩', label: 'BEFORE' }, after: { thumb: '😍', label: 'AFTER 3 DAYS*' }, likes: '112k likes',
    caption: 'I put this serum on for 3 days. Now my mirror asks for my number. #ad #notsponsored',
    fine: '*After: 5 filters and better light.',
  },
];

/** The ad the pop-up shows on its `turn`-th appearance, wrapping round. */
export function popAt(turn: number): PopAd {
  return POPUPS[turn % POPUPS.length] ?? POPUPS[0]!;
}

/** Which of the 6 layouts PopUpLooks.tsx draws: the two shops differ by sale. */
export function layoutOf(ad: PopAd): string {
  return ad.look === 'shop' ? `shop-${ad.sale}` : ad.look;
}

/** "-93%": the fake discount, from the two prices. */
export function discountText(ad: { wasAgorot: number; nowAgorot: number }): string {
  return `-${Math.round((100 * (ad.wasAgorot - ad.nowAgorot)) / ad.wasAgorot)}%`;
}

/** The line a test finds an ad by. */
export function popupTitle(ad: PopAd): string {
  if (ad.look === 'grid') return ad.heading;
  if (ad.look === 'shop') return ad.name;
  return ad.look === 'beforeAfter' ? ad.handle : ad.headline;
}

/** Every text an ad shows, for the copy tests (copy.test.ts, parody.test.ts). */
export function popupTexts(ad: PopAd): string[] {
  if (ad.look === 'spotlight') return [ad.label, ad.sticker, ad.counter, ad.headline, ad.tease, ad.source];
  if (ad.look === 'grid') return [ad.label, ad.heading, ...ad.tiles.flatMap((t) => [t.headline, t.badge])];
  if (ad.look === 'video') return [ad.label, ad.handle, ad.duration, ad.views, ad.headline, ad.caption];
  if (ad.look === 'beforeAfter')
    return [ad.label, ad.handle, ad.before.label, ad.after.label, ad.likes, ad.caption, ad.fine];
  const prices = [formatShekels(ad.nowAgorot), formatShekels(ad.wasAgorot), discountText(ad)];
  return [ad.label, ad.store, ad.sticker, ad.name, ad.pitch, ad.rating, ...prices, ...ad.urgency, ad.cta];
}
