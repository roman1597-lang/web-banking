// D111, toned down (his ask, 2026-11-23): the Y2K theme keeps the
// system's mouse cursor, and only the ticker, the piggy and the "NEW!"
// badge still move.
import { expect, it } from 'vitest';
import { FLASH_SECONDS, MOVE_SECONDS } from './motion';
import { y2kTheme } from './themes';

it('keeps the system mouse cursor', () => {
  const baseline = JSON.stringify(y2kTheme.components?.MuiCssBaseline ?? {});
  expect(baseline).not.toContain('cursor');
});

it('moves only the ticker, the piggy and the NEW! badge', () => {
  expect(Object.keys(MOVE_SECONDS).sort()).toEqual(['piggy', 'ticker']);
  expect(Object.keys(FLASH_SECONDS)).toEqual(['newBadge']);
});
