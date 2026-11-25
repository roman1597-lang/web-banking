// D111 (WB-79): ads that act out their joke. What each one says after n
// presses is a pure function, so these CI tests pin every rule.
import { expect, it } from 'vitest';
import {
  CLOSE_ASKS, DEALS, MODEM_SPEEDS, TOOLBARS_MAX, TRANSFER_TENTHS,
  dealText, modemSpeed, modemText, piggyText, queueText, toolbarText, transferText,
} from './gags';

it('the piggy pays out on the 3rd punch, and charges a fee per punch', () => {
  expect(piggyText(2)).not.toMatch(/won/);
  expect(piggyText(3)).toMatch(/^You won .*₪2\.50 x 3\.$/);
  expect(piggyText(5)).toContain('₪2.50 x 5');
});

it('an instant transfer crawls a tenth of a business day per fee, and stops at zero', () => {
  expect(transferText(3)).toBe('4.7 business days left. Instant fees paid: 3.');
  // Whole tenths, as agorot for money (D4): 5 minus 0.1, 50 times, leaves
  // 1e-15 in floats, never 0, so the transfer would never arrive.
  expect(transferText(TRANSFER_TENTHS)).toBe(`Arrived. Instant fees paid: ${TRANSFER_TENTHS}.`);
  expect(transferText(TRANSFER_TENTHS + 1)).toMatch(/^Arrived\./);
});

it('pressing 1 moves you back in the queue', () => {
  const place = (n: number) => Number(/number (\d+)/.exec(queueText(n))?.[1]);
  for (let n = 1; n < 6; n++) expect(place(n)).toBeGreaterThan(place(n - 1));
});

it('the man in the coat shows one more deal per press; the last one stays (WB-93)', () => {
  for (let n = 1; n <= DEALS.length; n++) expect(dealText(n)).toBe(DEALS[n - 1]);
  expect(dealText(DEALS.length + 9)).toBe(DEALS[DEALS.length - 1]);
  expect(DEALS[0]).toMatch(/watch/);
  expect(DEALS[DEALS.length - 1]).toMatch(/watch.*was yours/); // he sold you your own
});

it('each BOOST slows the modem a step, down to a carrier pigeon, and it stays there (WB-91)', () => {
  for (let n = 1; n < MODEM_SPEEDS.length; n++) expect(modemSpeed(n)).toBe(MODEM_SPEEDS[n]);
  expect(modemSpeed(MODEM_SPEEDS.length + 5)).toBe('a carrier pigeon');
  expect(modemText(2)).toBe('Boosted 2x!!! Your modem: 14.4k!!!');
});

it('each toolbar eats a fifth of the page; at five the website is gone (WB-91)', () => {
  expect(toolbarText(1)).toBe('1 toolbar installed!!! Website left: 80%!!!');
  expect(toolbarText(2)).toBe('2 toolbars installed!!! Website left: 60%!!!');
  expect(toolbarText(TOOLBARS_MAX)).toMatch(/website is gone/);
  expect(toolbarText(TOOLBARS_MAX + 3)).toMatch(/^8 toolbars!!! The website is gone/);
});

it('the Confirm ad asks 3 times, and no gag text reads like a signed ₪ amount', () => {
  expect(CLOSE_ASKS).toHaveLength(3);
  expect(CLOSE_ASKS[0]).toBe('ARE YOU SURE you want to close this ad?!?');
  const texts = [...CLOSE_ASKS];
  for (let n = 0; n <= TRANSFER_TENTHS + 1; n++) texts.push(piggyText(n), transferText(n), queueText(n), dealText(n));
  for (const text of texts) expect(text, text).not.toMatch(/[+-]₪\d/);
});
