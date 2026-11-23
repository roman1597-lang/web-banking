// D111: the parody ads show only in the Y2K theme; every ad's [X] closes
// it, and it comes back with the next ad; banners rotate; the page under
// the ads works as before. Run once (D109).
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appRoutes } from '../App';
import { fakeFetch } from '../test-utils';
import { ADS, POPUPS } from './ads';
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
  expect(screen.getByText('PUNCH THE PIGGY, WIN A PDA!!!')).toBeTruthy();
  expect(screen.getByText('IS YOUR MONEY Y2K READY?')).toBeTruthy();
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
  expect(banner().queryByText('PUNCH THE PIGGY, WIN A PDA!!!')).toBeNull();
  expect(banner().getByText(ADS[1]!.title)).toBeTruthy();
});

it('Y2K Dashboard: its own banner above the real balance', async () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeFetch([
    {
      status: 200,
      body: { email: 'sender@example.com', phone: '+972501234567', balanceAgorot: 523000, transactions: [] },
    },
  ]);
  renderAt('/dashboard');
  expect(await screen.findByText('₪5,230.00')).toBeTruthy();
  expect(screen.getByText('YOUR SHEKELS ARE LONELY')).toBeTruthy();
});
