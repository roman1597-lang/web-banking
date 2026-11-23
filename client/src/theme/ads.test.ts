// D111: which parody banner ad a page gets, by its heading or page name.
import { expect, it } from 'vitest';
import { bannerFor } from './ads';

it('gives each page its own banner ad', () => {
  expect(bannerFor('Log in').title).toBe('PUNCH THE PIGGY, WIN A PDA!!!');
  const pages = ['Log in', 'Create your account', 'Enter your passcode', 'Dashboard', 'Send money'];
  expect(new Set(pages.map((p) => bannerFor(p).title)).size).toBe(5);
});

it('rents out the space on any other page', () => {
  expect(bannerFor('').title).toBe('THIS SPACE FOR RENT');
  expect(bannerFor('constructor').title).toBe('THIS SPACE FOR RENT');
});
