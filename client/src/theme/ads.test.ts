// D111: the parody ads: which banner a page starts with, the pool each
// slot walks through, and what the pop-up says about closed ads.
import { expect, it } from 'vitest';
import { ADS, BANNERS, POPUPS, TOWERS, TOWER_STARTS, TOWER_STRIDE, adAt, bannerFor, closedNote } from './ads';

it('has various ads, each title once', () => {
  expect(ADS.length).toBeGreaterThanOrEqual(20);
  expect(new Set(ADS.map((a) => a.title)).size).toBe(ADS.length);
});

it('moves to the next ad each turn and wraps around', () => {
  expect(adAt(ADS, 0, 1)).toBe(ADS[1]);
  expect(adAt(ADS, ADS.length - 1, 1)).toBe(ADS[0]);
});

it('never shows one ad in two places, however the closes fall', () => {
  expect(BANNERS.filter((ad) => TOWERS.includes(ad))).toHaveLength(0);
  const [left, right] = TOWER_STARTS as [number, number];
  for (let a = 0; a < 2 * TOWERS.length; a++)
    for (let b = 0; b < 2 * TOWERS.length; b++)
      expect(adAt(TOWERS, left, a, TOWER_STRIDE)).not.toBe(adAt(TOWERS, right, b, TOWER_STRIDE));
});

it('mocks the reader more with each closed ad', () => {
  expect(closedNote(0)).toBe('');
  expect(closedNote(1)).toBe('You closed 1 ad. Bold move.');
  expect(closedNote(2)).toBe('You closed 2 ads. Our ad team is worried.');
  expect(closedNote(5)).toMatch(/^You closed 5 ads\. Each close now costs/);
});

it('gives each page its own banner ad', () => {
  expect(bannerFor('Log in').title).toBe('Punch the piggy, win a prize');
  const pages = ['Log in', 'Create your account', 'Enter your passcode', 'Dashboard', 'Send money'];
  expect(new Set(pages.map((p) => bannerFor(p).title)).size).toBe(5);
});

it('opens with an acting ad where its joke fits (WB-79)', () => {
  expect(bannerFor('Log in').gag).toBe('piggy');
  expect(bannerFor('Dashboard').gag).toBe('queue');
  expect(bannerFor('Send money').gag).toBe('transfer');
  expect(POPUPS.slice(0, 2).map((a) => a.gag)).toEqual(['retry', 'confirm']);
  // Each gag lives in one ad only.
  const gags = [...ADS, ...POPUPS].flatMap((a) => (a.gag ? [a.gag] : []));
  expect(new Set(gags).size).toBe(gags.length);
});

it('rents out the space on any other page', () => {
  expect(bannerFor('').title).toBe('This space for rent');
  expect(bannerFor('constructor').title).toBe('This space for rent');
});
