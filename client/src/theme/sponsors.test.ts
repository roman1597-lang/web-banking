// D111: the sponsored content: one native ad per page, and no ad text
// written like a transaction amount, so no ad can pass for money.
import { expect, it } from 'vitest';
import { ADS, POPUPS } from './ads';
import { BALANCE_SPONSOR, COOKIE_LINES, COUPON, PRESENTED_BY, nativeFor } from './sponsors';

const PAGES = ['Log in', 'Create your account', 'Enter your passcode', 'Dashboard', 'Send money'];

it('gives each page its own native ad, and a default anywhere else', () => {
  expect(new Set(PAGES.map((p) => nativeFor(p).title)).size).toBe(5);
  expect(nativeFor('constructor').title).toBe('YOUR AD COULD BE HERE');
});

it('never writes an ad like a transaction amount (a signed ₪ sum)', () => {
  const copy = [...ADS, ...POPUPS, ...PAGES.map(nativeFor)].flatMap((a) => [a.title, a.body, a.cta]);
  copy.push(PRESENTED_BY, BALANCE_SPONSOR, COUPON.title, COUPON.body, ...COOKIE_LINES);
  for (const text of copy) expect(text, text).not.toMatch(/[+-]₪\d/);
});
