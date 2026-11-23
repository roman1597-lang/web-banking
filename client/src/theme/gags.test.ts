// D111 (WB-79): ads that act out their joke. What each one says after n
// presses is a pure function, so these CI tests pin every rule.
import { expect, it } from 'vitest';
import { CLOSE_ASKS, TRANSFER_TENTHS, piggyText, queueText, retryText, transferText } from './gags';

it('the piggy pays out on the 3rd punch, and charges a fee per punch', () => {
  expect(piggyText(2)).not.toMatch(/won/);
  expect(piggyText(3)).toMatch(/^You won/);
  expect(piggyText(3)).toContain('₪2.50 x 3');
  expect(piggyText(5)).toContain('₪2.50 x 5');
});

it('an instant transfer crawls a tenth of a business day per fee, and stops at zero', () => {
  expect(transferText(0)).toBe('5.0 business days left. Instant fees paid: 0.');
  expect(transferText(3)).toBe('4.7 business days left. Instant fees paid: 3.');
  // Whole tenths, as agorot for money (D4): 5 minus 0.1, 50 times, leaves
  // 1e-15 in floats, never 0, so the transfer would never arrive.
  expect(transferText(TRANSFER_TENTHS)).toBe(`Arrived. Instant fees paid: ${TRANSFER_TENTHS}.`);
  expect(transferText(TRANSFER_TENTHS + 1)).toMatch(/^Arrived\./);
});

it('pressing 1 for a human moves you back in the queue', () => {
  const place = (n: number) => Number(/number (\d+)/.exec(queueText(n))?.[1]);
  expect(place(0)).toBe(7);
  for (let n = 1; n < 6; n++) expect(place(n)).toBeGreaterThan(place(n - 1));
});

it('Retry never finds the savings: each try brings another error', () => {
  for (let n = 1; n <= 8; n++) expect(retryText(n)).toMatch(/^Error \d{3}: /);
  expect(retryText(2)).not.toBe(retryText(1));
});

it('the confirm ad asks three times before its [X] closes it', () => {
  expect(CLOSE_ASKS).toHaveLength(3);
  expect(CLOSE_ASKS[0]).toBe('Are you sure you want to close this ad?');
});

it('no gag text reads like a signed ₪ amount', () => {
  const texts = [...CLOSE_ASKS];
  for (let n = 0; n <= TRANSFER_TENTHS + 1; n++)
    texts.push(piggyText(n), transferText(n), queueText(n), retryText(n));
  for (const text of texts) expect(text, text).not.toMatch(/[+-]₪\d/);
});
