// D111: the parody ads show only in the Y2K theme; every ad's [X] closes
// it, and it comes back with the next ad (the pop-up's in a random order
// since 2026-11-26, his ask); banners rotate; four ads act out
// their joke through named buttons (WB-79, WB-91), never the pop-up (WB-94); the page under the ads works
// as before. Run once (D109).
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appRoutes } from '../App';
import { fakeFetch } from '../test-utils';
import { ADS, TOWERS, TOWER_STARTS } from './ads';
import { POPUPS, popupTexts, popupTitle } from './popups';
import { piggyText, queueText, toolbarText, transferText } from './gags';
import { STORAGE_KEY } from './mode';
import { AD_SECONDS } from './motion';
import { ThemeModeProvider } from './ThemeMode';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderAt(url: string) {
  render(
    <ThemeModeProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>{appRoutes}</Routes>
      </MemoryRouter>
    </ThemeModeProvider>,
  );
}

/** Fakes only the timers the ads use, so React's own scheduling is real. */
function fakeAdTimers() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
}
const wait = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000));

/** Which of POPUPS the pop-up shows now, by its title; -1 for none. */
function shownPop(): number {
  const pop = screen.queryByRole('complementary', { name: 'Pop-up ad' });
  if (!pop) return -1;
  return POPUPS.findIndex((ad) => within(pop).queryAllByText(popupTitle(ad)).length > 0);
}

it('classic Login shows no ads', () => {
  renderAt('/login');
  expect(screen.queryAllByText('ADVERTISEMENT')).toHaveLength(0);
  expect(screen.queryAllByRole('button', { name: /^Close .*ad$/ })).toHaveLength(0);
});

it('Y2K Login: banner, two skyscrapers and a pop-up, each with an [X]', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  renderAt('/login');
  expect(screen.getByText('Punch the piggy, win a prize')).toBeTruthy();
  expect(screen.getByText(TOWERS[TOWER_STARTS[1]!]!.title)).toBeTruthy(); // the right skyscraper's first
  expect(shownPop()).toBeGreaterThanOrEqual(0);
  for (const name of ['Close banner ad', 'Close pop-up ad'])
    expect(screen.getByRole('button', { name })).toBeTruthy();
  // jsdom ignores @media, so the skyscrapers keep their narrow-screen
  // display: none here; `hidden` finds them. A 1440 px screenshot shows them.
  for (const name of ['Close left ad', 'Close right ad'])
    expect(screen.getByRole('button', { name, hidden: true })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
});

/** The banner alone: a skyscraper can show the same ad as it rotates. */
const banner = () => within(screen.getByRole('complementary', { name: 'Banner ad' }));

it('a closed ad comes back with the next one, and the pop-up counts closes', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeAdTimers();
  renderAt('/login');
  const first = shownPop();
  fireEvent.click(screen.getByRole('button', { name: 'Close pop-up ad' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close banner ad' }));
  expect(shownPop()).toBe(-1);
  expect(screen.getByText('This ad was closed. It misses you already.')).toBeTruthy();
  wait(AD_SECONDS.comeback);
  expect(shownPop()).toBeGreaterThanOrEqual(0);
  expect(shownPop()).not.toBe(first); // never the same ad twice in a row
  expect(screen.getByText('You closed 2 ads. Our ad team is worried.')).toBeTruthy();
  expect(banner().getByText(ADS[1]!.title)).toBeTruthy(); // its next ad
  expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
});

it('the banner rotates to the next ad while it is shown', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeAdTimers();
  renderAt('/login');
  wait(AD_SECONDS.rotate);
  expect(banner().queryByText('Punch the piggy, win a prize')).toBeNull();
  expect(banner().getByText(ADS[1]!.title)).toBeTruthy();
});

/** Clicks the button with this accessible name: the acting ads' controls are real, named buttons. */
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

it('the piggy pays out on the 3rd punch, with a fee, and holds its banner', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeAdTimers();
  renderAt('/login');
  for (let n = 0; n < 3; n++) press('Punch the piggy');
  expect(banner().getByText(piggyText(3))).toBeTruthy();
  wait(AD_SECONDS.rotate); // an ad in play does not rotate away
  expect(banner().getByText(ADS[0]!.title)).toBeTruthy();
});

it('the pop-up shows each ad whole in a Windows 98 window, with no button but its [X], which closes it at once (WB-94, WB-95, WB-101)', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeAdTimers();
  renderAt('/login');
  const seen = new Set<number>();
  for (let turn = 0; turn < POPUPS.length; turn++) {
    const pop = within(screen.getByRole('complementary', { name: 'Pop-up ad' }));
    const shown = shownPop();
    seen.add(shown);
    // Every text the CI copy tests read is on screen, so they read what shows.
    for (const text of popupTexts(POPUPS[shown]!)) expect(pop.getAllByText(text).length, text).toBeGreaterThan(0);
    expect(pop.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Close pop-up ad']);
    // A Windows 98 window like every other ad: the theme's [X], not today's thin ✕ (WB-95).
    expect(pop.getByRole('button', { name: 'Close pop-up ad' }).textContent).toBe('X');
    press('Close pop-up ad');
    expect(screen.queryByRole('complementary', { name: 'Pop-up ad' })).toBeNull();
    wait(AD_SECONDS.comeback);
  }
  expect(seen.size).toBe(POPUPS.length); // one round shows every ad once
});

it('the left skyscraper stacks a toolbar per press, and holds still (WB-91)', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeAdTimers();
  renderAt('/login');
  // jsdom ignores @media, so the skyscrapers stay display: none; `hidden` finds them.
  const install = () => fireEvent.click(screen.getByRole('button', { name: 'Install a toolbar', hidden: true }));
  install();
  install();
  expect(screen.getByText(toolbarText(2))).toBeTruthy();
  wait(AD_SECONDS.rotate); // a pressed ad stays until its [X]
  expect(screen.getByText(toolbarText(2))).toBeTruthy();
});

const account = { status: 200, body: { email: 'sender@example.com', phone: '+972501234567', balanceAgorot: 523000, transactions: [] } };

it('Y2K Dashboard: the queue ad above the real balance; pressing 1 moves you back', async () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeFetch([account]);
  renderAt('/dashboard');
  expect(await screen.findByText('₪5,230.00')).toBeTruthy();
  press('Press 1 for a human');
  expect(screen.getByText(queueText(1))).toBeTruthy();
});

it('Y2K Send money: "Make it instant" buys a tenth of a business day, for a fee', async () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeFetch([account]);
  renderAt('/transfer');
  expect(await screen.findByLabelText('To (email)')).toBeTruthy();
  press('Make it instant');
  expect(screen.getByText(transferText(1))).toBeTruthy();
});
