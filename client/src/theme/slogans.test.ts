// D111: which parody slogan a signed-out page gets, by its card heading.
import { expect, it } from 'vitest';
import { sloganFor } from './slogans';

it('gives each signed-out page its own slogan, by its heading', () => {
  expect(sloganFor('Log in').headline).toBe('Log on to the e-Revolution!');
  const pages = ['Log in', 'Create your account', 'Enter your passcode'];
  const headlines = new Set(pages.map((h) => sloganFor(h).headline));
  expect(headlines.size).toBe(3);
});

it('falls back to the default slogan for any other heading', () => {
  expect(sloganFor('Something new').headline).toBe('The bank of tomorrow, today!');
  // A plain-object lookup would find Object.prototype.constructor here.
  expect(sloganFor('constructor').headline).toBe('The bank of tomorrow, today!');
});
