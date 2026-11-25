// D111 (his picks 2026-11-25, WB-91): only the banner keeps the bank
// satire. Every other ad is loud parody of 1999 web junk: a title in
// capitals that ends in !!! or ?!?, and no bank word. No ad names a web
// address. The scam pop-ups have their own test (scams.test.ts).
import { expect, it } from 'vitest';
import { BANNERS, POPUPS, TOWERS } from './ads';
import { CLOSE_ASKS, modemText, retryText, toolbarText } from './gags';
import { BALANCE_SPONSOR, COUPON, PRESENTED_BY, nativeFor } from './sponsors';

const PAGES = ['Log in', 'Create your account', 'Enter your passcode', 'Dashboard', 'Send money', 'other'];
const LOUD = [...TOWERS, ...POPUPS, ...PAGES.map(nativeFor)];

// What a bank sells or charges; a shop price in ₪ is not one.
const BANK =
  /\b(bank\w*|fees?|overdraft|balance|savings?|loans?|mortgage|interest|apr|deposits?|transfers?|accounts?|credit|debts?|dividends?|refinanc\w*|checking|shekels?|money)\b/i;

function loudTexts(): string[] {
  const texts = LOUD.flatMap((a) => [a.title, a.body, a.cta]);
  texts.push(...CLOSE_ASKS, PRESENTED_BY, BALANCE_SPONSOR, COUPON.title, COUPON.body);
  for (let n = 0; n <= 8; n++) texts.push(retryText(n), modemText(n), toolbarText(n));
  return texts;
}

it('keeps every bank word in the banner: no other ad has one', () => {
  for (const text of loudTexts()) expect(text, text).not.toMatch(BANK);
});

it('shouts every other title in capitals, ending in !!! or ?!?', () => {
  for (const { title } of [...LOUD, COUPON]) {
    expect(title, title).toBe(title.toUpperCase());
    expect(title, title).toMatch(/[!?]{3}$/);
  }
});

it('names no web address in any ad, the banner included', () => {
  // "http", "www." or any "name.tld"; "₪49.90" or "3.5" has a digit after its dot.
  const address = /https?:|www\.|\b[a-z0-9-]+\.[a-z]{2,}\b/i;
  const banner = BANNERS.flatMap((a) => [a.title, a.body, a.cta]);
  for (const text of [...loudTexts(), ...banner]) expect(text, text).not.toMatch(address);
});
