// D111: "no ad text is a signed ₪ amount" (docs/design.md, section 6), for
// every string the Y2K theme can show: ads, pop-ups, the scam pop-ups, the
// closed-ads note, the in-page sponsors, the slogans, the footer and the
// gags. A signed sum
// ("-₪10.50") is how the transaction table writes money, so a text in that
// form could pass for a real transaction (audit 2026-11-24, finding 1).
import { expect, it } from 'vitest';
import { ADS, POPUPS, closedNote } from './ads';
import { CLOSE_ASKS, TRANSFER_TENTHS, modemText, piggyText, queueText, retryText, toolbarText, transferText } from './gags';
import { SCAMS } from './scams';
import { BADGES, FINE_PRINT, FOOTER, HIT_COUNT, MISSION, TICKER, WELCOME, sloganFor } from './slogans';
import { BALANCE_SPONSOR, COUPON, PRESENTED_BY, nativeFor } from './sponsors';

// The five page headings, and one that has no slogan of its own.
const HEADINGS = ['Log in', 'Create your account', 'Enter your passcode', 'Dashboard', 'Send money', 'other'];

function everyText(): string[] {
  const ads = [...ADS, ...POPUPS, ...HEADINGS.map(nativeFor)].flatMap((a) => [a.title, a.body, a.cta]);
  const slogans = HEADINGS.map(sloganFor).flatMap((s) => [s.headline, s.small]);
  const scams = SCAMS.flatMap((s) => [s.window, s.title, s.body, s.bait, s.reveal]);
  const texts = [...ads, ...slogans, ...scams, ...CLOSE_ASKS, ...BADGES, ...Object.values(FOOTER)];
  texts.push(TICKER, WELCOME, FINE_PRINT, MISSION, HIT_COUNT, PRESENTED_BY, BALANCE_SPONSOR, COUPON.title, COUPON.body);
  // The texts that change with a count: every count the tests can reach.
  for (let n = 0; n <= TRANSFER_TENTHS + 1; n++)
    texts.push(closedNote(n), piggyText(n), transferText(n), queueText(n), retryText(n), modemText(n), toolbarText(n));
  return texts;
}

it('no text of the Y2K theme is written like a transaction (a signed ₪ sum)', () => {
  const texts = everyText();
  expect(texts.length).toBeGreaterThan(300); // the lists really were read
  for (const text of texts) expect(text, text).not.toMatch(/[+-]\s*₪\s*\d/);
});
