// D111: the parody ads show only in the Y2K theme; every ad's [X] closes
// it, and it comes back with the next ad; banners rotate; seven ads act out
// their joke through named buttons (WB-79, WB-91); the page under the ads works
// as before. Run once (D109).
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appRoutes } from '../App';
import { fakeFetch } from '../test-utils';
import { ADS, POPUPS, TOWERS, TOWER_STARTS } from './ads';
import { CLOSE_ASKS, dealText, modemText, piggyText, queueText, toolbarText, transferText } from './gags';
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
  expect(screen.getByText(POPUPS[0]!.title)).toBeTruthy();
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
  fireEvent.click(screen.getByRole('button', { name: 'Close pop-up ad' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close banner ad' }));
  expect(screen.queryByText(POPUPS[0]!.title)).toBeNull();
  expect(screen.getByText('This ad was closed. It misses you already.')).toBeTruthy();
  wait(AD_SECONDS.comeback);
  expect(screen.getByText(POPUPS[1]!.title)).toBeTruthy();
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

it('pop-ups: the coat shows the next deal; Confirm asks about its own [X] 3 times', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeAdTimers();
  renderAt('/login');
  press('Show me more deals');
  press('Show me more deals');
  expect(screen.getByText(dealText(2))).toBeTruthy();
  press('Close pop-up ad'); // the deals pop-up closes at once
  wait(AD_SECONDS.comeback);
  press('Close pop-up ad');
  expect(screen.getByText(CLOSE_ASKS[0]!)).toBeTruthy();
  press('No, I love ads');
  expect(screen.getByText(POPUPS[1]!.title)).toBeTruthy();
  for (const name of ['Close pop-up ad', 'Yes, close it', 'Yes, close it']) press(name);
  expect(screen.getByText(CLOSE_ASKS[2]!)).toBeTruthy();
  press('Yes, close it');
  expect(screen.queryByRole('complementary', { name: 'Pop-up ad' })).toBeNull();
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

it('the 3rd pop-up: each BOOST slows the modem (WB-91)', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeAdTimers();
  renderAt('/login');
  press('Close pop-up ad'); // the deals pop-up
  wait(AD_SECONDS.comeback);
  for (const name of ['Close pop-up ad', 'Yes, close it', 'Yes, close it', 'Yes, close it']) press(name); // Confirm
  wait(AD_SECONDS.comeback);
  press('Boost my modem');
  press('Boost my modem');
  expect(screen.getByText(modemText(2))).toBeTruthy();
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
