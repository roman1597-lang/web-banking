// D111 (his picks 2026-11-25, WB-94, WB-101): the bottom-right pop-up
// sells today's kind of ad (2010s-2020s): miracle cures, beauty and
// clickbait. Since WB-101 each of the 6 ads has a layout of its own and
// the trick real clickbait uses; still nothing to click but its [X]
// (Y2kAds.test.tsx). parody.test.ts keeps bank words and web addresses
// out; copy.test.ts keeps signed ₪ sums out.
import { expect, it } from 'vitest';
import { POPUPS, layoutOf, nextRound, popAt, popOrder, popupTexts } from './popups';

it('has 6 ads, each in a layout of its own: no two pop-ups look alike', () => {
  expect(POPUPS).toHaveLength(6);
  expect(new Set(POPUPS.map(layoutOf)).size).toBe(6);
});

it('marks every ad as an ad, the way real ones are marked', () => {
  for (const ad of POPUPS) expect(['Sponsored', 'Promoted', 'Ad', 'Paid partnership']).toContain(ad.label);
});

it('gives every ad the hook real clickbait uses', () => {
  for (const ad of POPUPS) {
    if (ad.look === 'spotlight') {
      expect(ad.counter).toMatch(/^1 of \d+$/); // a slideshow you must click through
      expect(ad.headline).toBe(ad.headline.toUpperCase());
    }
    if (ad.look === 'grid') {
      expect(ad.tiles).toHaveLength(4); // the 2x2 "chumbox"
      for (const tile of ad.tiles) expect(tile.badge).toMatch(/^#\d/);
      expect(ad.tiles.map((t) => t.badge).join(' ')).toMatch(/will shock you/i);
    }
    if (ad.look === 'video') expect(ad.duration).toMatch(/^\d+:\d\d$/); // a play button on a still
    if (ad.look === 'beforeAfter') expect(ad.fine).toMatch(/^\*/); // the asterisk that undoes the photo
  }
});

it('uses the real shop tricks: a fake discount, fake scarcity, a countdown that is only text', () => {
  const shops = POPUPS.filter((ad) => ad.look === 'shop');
  expect(shops).toHaveLength(2);
  for (const ad of shops) {
    expect(ad.wasAgorot).toBeGreaterThan(ad.nowAgorot);
    expect(ad.sticker).toBe(ad.sticker.toUpperCase());
    expect(ad.urgency.join(' ')).toMatch(/only \d+ left/i);
    expect(ad.urgency.join(' ')).toMatch(/ends in \d\d:\d\d/);
  }
});

// His ask, 2026-11-26: the pop-up shows its ads in a random order.
it('shuffles each round: every ad once, never the same ad twice in a row, even where it wraps', () => {
  const order = popOrder(200);
  const all = POPUPS.map((_, i) => i);
  for (let r = 0; r < 200; r++) {
    const round = order.slice(r * POPUPS.length, (r + 1) * POPUPS.length);
    expect([...round].sort((a, b) => a - b)).toEqual(all);
  }
  for (let t = 1; t < order.length; t++) expect(order[t], `turn ${t}`).not.toBe(order[t - 1]);
  expect(order[0]).not.toBe(order.at(-1));
});

it('moves the ad that ended the last round off the front of the next', () => {
  const keep = () => 0.9999; // Fisher-Yates then swaps nothing: 0, 1, 2, ...
  expect(nextRound(undefined, keep)).toEqual(POPUPS.map((_, i) => i));
  expect(nextRound(0, keep)[0]).not.toBe(0);
});

it('wraps round the order, and lists every text an ad shows', () => {
  const order = popOrder(1);
  expect(popAt(0, order)).toBe(POPUPS[order[0]!]);
  expect(popAt(order.length + 1, order)).toBe(POPUPS[order[1]!]);
  for (const ad of POPUPS) for (const text of popupTexts(ad)) expect(text.trim()).not.toBe('');
});
