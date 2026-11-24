// D111 (WB-83, his pick 2026-11-24): the scam pop-up that replaced the
// cookie notice. Satire of the scams banks warn about, inside his limits:
// obvious parody, no real bank, brand or domain name, nothing to type,
// nowhere to go (Y2kSponsored.test.tsx). copy.test.ts checks its ₪ sums.
import { expect, it } from 'vitest';
import { SCAMS, scamAt } from './scams';

const texts = SCAMS.flatMap((s) => [s.window, s.title, s.body, s.bait, s.reveal]);

it('has 3-4 scams, each with a pitch, a bait button and its catch', () => {
  expect(SCAMS.length).toBeGreaterThanOrEqual(3);
  expect(SCAMS.length).toBeLessThanOrEqual(4);
  for (const text of texts) expect(text.trim()).not.toBe('');
});

it('names no web address and no real bank or brand', () => {
  // Any address, real or made up: "http", "www." or any "name.tld"
  // ("bit.ly", "x.app"); a sum like "₪49.90" has digits after its dot.
  const address = /https?:|www\.|\b[a-z0-9-]+\.[a-z]{2,}\b/i;
  // Names a real scam borrows: Israeli banks, card and payment brands.
  const real =
    /\b(leumi|hapoalim|discount|mizrahi|tefahot|yahav|otsar|massad|isracard|paybox|revolut|visa|mastercard|paypal|amex|western union|google|apple|microsoft|amazon|intel)\b/i;
  for (const text of texts) {
    expect(text, text).not.toMatch(address);
    expect(text, text).not.toMatch(real);
  }
});

it('walks the scams in order and wraps round', () => {
  expect(scamAt(0)).toBe(SCAMS[0]);
  expect(scamAt(1)).toBe(SCAMS[1]);
  expect(scamAt(SCAMS.length)).toBe(SCAMS[0]);
});
