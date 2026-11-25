// WB-102 (his picks 2026-11-25): the brand panel beside the signed-out
// card shows in the classic look only, and slides in once it scrolls into
// view. Without IntersectionObserver (old browsers, jsdom) it shows at
// once. Run once (D109).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthCard } from '../components/AuthCard';
import { BRAND } from './brand';
import { ThemeModeProvider } from './ThemeMode';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderCard() {
  render(
    <ThemeModeProvider>
      <AuthCard heading="Log in">form</AuthCard>
    </ThemeModeProvider>,
  );
}
const panel = () => screen.queryByRole('region', { name: BRAND.headline });

it('shows the brand beside the card in classic, and not in Y2K', () => {
  renderCard();
  expect(panel()?.dataset.reveal).toBe('in');
  for (const f of BRAND.features) expect(screen.getByText(f.title)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: "Party like it's 1999" }));
  expect(panel()).toBeNull();
});

it('waits out of view, then slides in once it scrolls into view', () => {
  type Seen = (entries: { isIntersecting: boolean }[]) => void;
  let seen: Seen = () => {};
  vi.stubGlobal('IntersectionObserver', class { constructor(callback: Seen) { seen = callback; } observe() {} disconnect() {} });
  renderCard();
  expect(panel()?.dataset.reveal).toBe('out');
  act(() => seen([{ isIntersecting: true }]));
  expect(panel()?.dataset.reveal).toBe('in');
});
