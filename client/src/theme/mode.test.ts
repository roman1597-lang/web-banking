// D111: which theme the app opens in. ?theme= in the URL wins (a link can
// show the Y2K look at once), then the saved pick, then the classic look.
import { expect, it } from 'vitest';
import { pickTheme } from './mode';

it('opens classic when nothing is set', () => {
  expect(pickTheme('', null)).toBe('classic');
});

it('opens the saved pick', () => {
  expect(pickTheme('', 'y2k')).toBe('y2k');
});

it('lets ?theme= in the URL win over the saved pick', () => {
  expect(pickTheme('?theme=y2k', 'classic')).toBe('y2k');
  expect(pickTheme('?theme=classic', 'y2k')).toBe('classic');
});

it('ignores an unknown name, in the URL or saved', () => {
  expect(pickTheme('?theme=vaporwave', 'y2k')).toBe('y2k');
  expect(pickTheme('', 'geocities')).toBe('classic');
});
