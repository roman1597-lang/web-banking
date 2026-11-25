// D111 (his picks 2026-11-25, WB-94, WB-101): the bottom-right pop-up
// sells today's kind of ad (2010s-2020s): miracle cures, beauty and
// clickbait. Since WB-101 each of the 6 ads has a layout of its own and
// the trick real clickbait uses; still nothing to click but its [X]
// (Y2kAds.test.tsx). parody.test.ts keeps bank words and web addresses
// out; copy.test.ts keeps signed ₪ sums out.
import { expect, it } from 'vitest';
import { POPUPS, layoutOf, popAt, popupTexts } from './popups';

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

it('walks the ads in order, wraps round, and lists every text an ad shows', () => {
  expect(popAt(0)).toBe(POPUPS[0]);
  expect(popAt(POPUPS.length + 1)).toBe(POPUPS[1]);
  for (const ad of POPUPS) for (const text of popupTexts(ad)) expect(text.trim()).not.toBe('');
});
