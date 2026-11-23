// D111: the Y2K theme may blink, but never faster than WCAG 2.3.1 allows
// (a seizure risk): at most 3 flashes a second, so each on-off cycle
// lasts 1/3 s or more.
import { expect, it } from 'vitest';
import { FLASH_SECONDS } from './motion';

it('flashes at most 3 times a second', () => {
  expect(Object.keys(FLASH_SECONDS).length).toBeGreaterThan(0);
  for (const [name, seconds] of Object.entries(FLASH_SECONDS)) {
    expect(seconds, name).toBeGreaterThanOrEqual(1 / 3);
  }
});
