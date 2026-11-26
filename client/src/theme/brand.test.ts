// WB-102 (his pick 2026-11-25): the brand panel beside the Log in and Sign
// up card. Compelling, but true: the copy claims only what this app does
// (design.md, section 7), and keeps the house rules of every other text.
import { expect, it } from 'vitest';
import { BRAND } from './brand';

const texts = [BRAND.headline, BRAND.lead, ...BRAND.features.flatMap((f) => [f.title, f.body])];

it('sells 3 features, each with a title of 4 words at most', () => {
  expect(BRAND.features).toHaveLength(3);
  for (const f of BRAND.features) expect(f.title.split(' ').length, f.title).toBeLessThanOrEqual(4);
});

it('promises nothing this app does not do', () => {
  // A demo holds no deposits: no insurance, interest, rates, prizes, rankings or security claims.
  const claim = /insur|guarant|interest|ap[ry]\b|%|free|award|#1|million|bank-grade|secur|fdic/i;
  for (const text of texts) expect(text, text).not.toMatch(claim);
  // The one number it states is the app's: the passcode has 6 digits (Passcode.tsx, the spec).
  expect(texts.join(' ')).toContain('6-digit');
});

it('writes no signed ₪ sum and no web address, like every other text', () => {
  for (const text of texts) {
    expect(text, text).not.toMatch(/[+-]\s*₪\s*\d/);
    expect(text, text).not.toMatch(/https?:|www\.|\b[a-z0-9-]+\.[a-z]{2,}\b/i);
  }
});

it('hides the way into Y2K in one word of the headline (his ask, 2026-11-26)', () => {
  expect(BRAND.headline.split(BRAND.secretWord)).toHaveLength(2); // exactly once
});
