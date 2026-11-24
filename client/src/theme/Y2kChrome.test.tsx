// D111: the parody frame shows only in the Y2K theme, and the page inside
// it works as before. Run once (D109).
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { appRoutes } from '../App';
import { fakeFetch } from '../test-utils';
import { STORAGE_KEY } from './mode';
import { ThemeModeProvider } from './ThemeMode';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

/** The real route table inside the theme provider, as main.tsx has it. */
function renderAt(url: string) {
  render(
    <ThemeModeProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>{appRoutes}</Routes>
      </MemoryRouter>
    </ThemeModeProvider>,
  );
}

it('classic Login shows no parody', () => {
  renderAt('/login');
  expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
  expect(screen.queryByText('Log on to the e-Revolution!')).toBeNull();
  expect(screen.queryByText('0001337')).toBeNull();
  expect(screen.queryByText('COOL SITE OF THE DAY')).toBeNull();
  expect(screen.queryByText(/1,000,000th visitor/)).toBeNull();
});

it('Y2K Login: every parody part around the same form', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  renderAt('/login');
  expect(screen.getByText('Log on to the e-Revolution!')).toBeTruthy();
  expect(screen.getByText(/100% Y2K COMPLIANT/)).toBeTruthy(); // the ticker
  // One ticker only (his ask, 2026-11-23: less sliding text). Tickers join
  // their items with "+++".
  expect(screen.getAllByText(/\+\+\+/)).toHaveLength(1);
  // A calmer top (his ask, 2026-11-23): a plain WordArt welcome, and no
  // prize bar or stuck progress bar.
  expect(screen.getByText('Welcome to the Future of Money')).toBeTruthy();
  expect(screen.queryByText(/1,000,000th visitor/)).toBeNull();
  expect(screen.queryByText(/99%/)).toBeNull();
  expect(screen.getByText(/^Our mission:/)).toBeTruthy();
  // No under-construction stripe (his ask, 2026-11-24, WB-83).
  expect(screen.queryByText(/UNDER CONSTRUCTION/i)).toBeNull();
  expect(screen.getByText('COOL SITE OF THE DAY')).toBeTruthy(); // a badge
  expect(screen.getByText('0001337')).toBeTruthy(); // the hit counter
  expect(screen.getByLabelText('Email')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
});

const account = {
  status: 200,
  body: {
    email: 'sender@example.com',
    phone: '+972501234567',
    balanceAgorot: 523000,
    transactions: [],
  },
};

it('Y2K Dashboard: its own slogan above the real balance', async () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeFetch([account]);
  renderAt('/dashboard');
  expect(await screen.findByText('₪5,230.00')).toBeTruthy();
  expect(screen.getByText('Your money, synergized.')).toBeTruthy();
});

it('Y2K Transfer: its own slogan above the same form', async () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  fakeFetch([account]);
  renderAt('/transfer');
  expect(await screen.findByLabelText('To (email)')).toBeTruthy();
  expect(screen.getByText('Beam your shekels through cyberspace!')).toBeTruthy();
});
