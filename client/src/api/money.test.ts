// Money in the client (D4): the Amount field's text -> integer agorot, and
// agorot -> the "₪5,230.00" text the designs show (docs/design.md, §3).
import { describe, expect, it } from 'vitest';
import { formatShekels, overMaximum, toAgorot } from './money';

describe('toAgorot', () => {
  it('whole agorot from the text, never through a float', () => {
    expect(toAgorot('10.5')).toBe(1050);
    expect(toAgorot('10.05')).toBe(1005);
    expect(toAgorot(' 7 ')).toBe(700);
    // parseFloat('0.29') * 100 is 28.999999999999996; this is exact.
    expect(toAgorot('0.29')).toBe(29);
  });

  it('null for text that is not a plain amount with up to 2 decimals', () => {
    for (const bad of ['', '10.', '.5', '1,000', '10.555', '1e3', '-5', 'abc'])
      expect(toAgorot(bad)).toBeNull();
  });

  it('edge (D65): the spec maximum 2^53 - 1 agorot passes, one more is null', () => {
    expect(toAgorot('90071992547409.91')).toBe(Number.MAX_SAFE_INTEGER);
    expect(toAgorot('90071992547409.92')).toBeNull();
  });
});

describe('overMaximum', () => {
  it('true only for a plain amount past 2^53 - 1 agorot (D65, audit 8)', () => {
    expect(overMaximum('90071992547409.92')).toBe(true);
    expect(overMaximum('90071992547409.91')).toBe(false);
    for (const other of ['10.555', 'abc', '']) expect(overMaximum(other)).toBe(false);
  });
});

describe('formatShekels', () => {
  it('two decimals and thousands commas; a sign only when asked', () => {
    expect(formatShekels(523_000)).toBe('₪5,230.00');
    expect(formatShekels(-1050, { signed: true })).toBe('-₪10.50');
    expect(formatShekels(25_000, { signed: true })).toBe('+₪250.00');
    expect(formatShekels(5)).toBe('₪0.05');
  });
});
