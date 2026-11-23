// D111: the parody ads show only in the Y2K theme, the pop-up's [X]
// closes it, and the page under the ads works as before. Run once (D109).
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { appRoutes } from '../App';
import { fakeFetch } from '../test-utils';
import { STORAGE_KEY } from './mode';
import { ThemeModeProvider } from './ThemeMode';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

function renderAt(url: string) {
  render(
    <ThemeModeProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>{appRoutes}</Routes>
      </MemoryRouter>
    </ThemeModeProvider>,
  );
}

it('classic Login shows no ads', () => {
  renderAt('/login');
  expect(screen.queryAllByText('ADVERTISEMENT')).toHaveLength(0);
  expect(screen.queryByRole('button', { name: 'Close ad' })).toBeNull();
});

it('Y2K Login: banner, skyscrapers and a pop-up whose [X] closes it', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  renderAt('/login');
  expect(screen.getByText('PUNCH THE PIGGY, WIN A PDA!!!')).toBeTruthy();
  expect(screen.getByText('IS YOUR MONEY Y2K READY?')).toBeTruthy();
  expect(screen.getByText('Flying Shekels 3D Screensaver')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close ad' }));
  expect(screen.queryByText('Flying Shekels 3D Screensaver')).toBeNull();
  expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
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
