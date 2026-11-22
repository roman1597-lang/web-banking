// A transaction's time as the Dashboard shows it (dashboard.svg):
// "21 Nov 2026, 09:30", 24-hour, in the viewer's time zone.
import { describe, expect, it } from 'vitest';
import { formatWhen } from './dates';

describe('formatWhen()', () => {
  it('day, short month, year, then 24-hour time', () => {
    expect(formatWhen('2026-11-21T09:30:00Z', 'UTC')).toBe('21 Nov 2026, 09:30');
    expect(formatWhen('2026-11-20T18:05:00Z', 'UTC')).toBe('20 Nov 2026, 18:05');
  });

  it('in the given time zone: Israel is UTC+2 in November', () => {
    expect(formatWhen('2026-11-21T22:30:00Z', 'Asia/Jerusalem')).toBe('22 Nov 2026, 00:30');
  });
});
