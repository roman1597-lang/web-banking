// D111: which parody slogan a page gets, by its heading.
import { expect, it } from 'vitest';
import { FOOTER, WELCOME, sloganFor } from './slogans';

it('writes the WordArt welcome in normal casing, no ~*~ (his ask, 2026-11-23)', () => {
  expect(WELCOME).toBe('Welcome to the Future of Money');
});

it('has no under-construction line in the footer (his ask, 2026-11-24, WB-83)', () => {
  for (const line of Object.values(FOOTER)) expect(line, line).not.toMatch(/under construction/i);
});

it('gives each page its own slogan, by its heading', () => {
  expect(sloganFor('Log in').headline).toBe('Log on to the e-Revolution!');
  const pages = ['Log in', 'Create your account', 'Enter your passcode', 'Dashboard', 'Send money'];
  const headlines = new Set(pages.map((h) => sloganFor(h).headline));
  expect(headlines.size).toBe(5);
});

it('falls back to the default slogan for any other heading', () => {
  expect(sloganFor('Something new').headline).toBe('The bank of tomorrow, today!');
  // A plain-object lookup would find Object.prototype.constructor here.
  expect(sloganFor('constructor').headline).toBe('The bank of tomorrow, today!');
});
