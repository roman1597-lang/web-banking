// D111 (his picks 2026-11-25, WB-94): the bottom-right pop-up sells
// today's kind of ad (2010s-2020s), each dressed in its own look: miracle
// cures, beauty and clickbait. Real tricks, absurd products, nothing to
// click but its [X] (Y2kAds.test.tsx). parody.test.ts keeps bank words and
// web addresses out; copy.test.ts keeps signed ₪ sums out.
import { expect, it } from 'vitest';
import { POPUPS, popAt, popupTexts } from './popups';

it('has 6 ads, 2 in each look: clickbait box, shop listing, sponsored post', () => {
  const count = (look: string) => POPUPS.filter((a) => a.look === look).length;
  expect([count('clickbait'), count('shop'), count('post')]).toEqual([2, 2, 2]);
});

it('marks every ad as an ad, the way real ones are marked', () => {
  for (const ad of POPUPS) expect(['Sponsored', 'Promoted', 'Ad', 'Paid partnership']).toContain(ad.label);
});

it('uses the real tricks: a fake discount, fake scarcity, a countdown that is only text', () => {
  for (const ad of POPUPS) {
    if (ad.look !== 'shop') continue;
    expect(ad.wasAgorot).toBeGreaterThan(ad.nowAgorot);
    expect(ad.urgency.join(' ')).toMatch(/only \d+ left/i);
    expect(ad.urgency.join(' ')).toMatch(/ends in \d\d:\d\d/);
  }
});

it('walks the ads in order, wraps round, and lists every text an ad shows', () => {
  expect(popAt(0)).toBe(POPUPS[0]);
  expect(popAt(POPUPS.length + 1)).toBe(POPUPS[1]);
  for (const ad of POPUPS) for (const text of popupTexts(ad)) expect(text.trim()).not.toBe('');
});
