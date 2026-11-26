// D111: the theme switch on the signed-out card swaps the MUI theme and
// remembers the pick across a reload. Run once (D109). Since 2026-11-26
// (his ask) the way in is a secret: the word "speed" in the brand
// headline; Y2K says so and shows a way back. Classic's primary
// is indigo #4f46e5 since WB-102 (his pick 2026-11-25; was MUI's #1976d2).
import { useTheme } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { AuthCard } from '../components/AuthCard';
import { STORAGE_KEY } from './mode';
import { ThemeModeProvider } from './ThemeMode';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

/** Prints the primary colour of the theme MUI hands to the page. */
function Probe() {
  return <span data-testid="primary">{useTheme().palette.primary.main}</span>;
}

function renderCard() {
  render(
    <ThemeModeProvider>
      <AuthCard heading="Log in">
        <Probe />
      </AuthCard>
    </ThemeModeProvider>,
  );
}

it('switches to Y2K and back, and saves each pick', () => {
  renderCard();
  expect(screen.getByTestId('primary').textContent).toBe('#4f46e5');
  fireEvent.click(screen.getByRole('button', { name: 'speed' }));
  expect(screen.getByTestId('primary').textContent).toBe('#000080');
  expect(localStorage.getItem(STORAGE_KEY)).toBe('y2k');
  fireEvent.click(screen.getByRole('button', { name: 'Take me back to 2026' }));
  expect(screen.getByTestId('primary').textContent).toBe('#4f46e5');
  expect(localStorage.getItem(STORAGE_KEY)).toBe('classic');
});

it('classic shows no 1999 button: the way in is the secret word', () => {
  renderCard();
  expect(screen.queryByRole('button', { name: "Party like it's 1999" })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Back to 2026' })).toBeNull();
});

it('Y2K tells you that you found the secret, and the header switch goes back too', () => {
  renderCard();
  fireEvent.click(screen.getByRole('button', { name: 'speed' }));
  expect(screen.getByText(/SECRET FOUND!!!/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Back to 2026' }));
  expect(screen.getByTestId('primary').textContent).toBe('#4f46e5');
  expect(screen.queryByText(/SECRET FOUND!!!/)).toBeNull();
});

it('opens in the saved theme after a reload', () => {
  localStorage.setItem(STORAGE_KEY, 'y2k');
  renderCard();
  expect(screen.getByTestId('primary').textContent).toBe('#000080');
  expect(screen.getByRole('button', { name: 'Back to 2026' })).toBeTruthy();
});

it('draws no switch outside the provider, so other page tests are unchanged', () => {
  render(<AuthCard heading="Log in">form</AuthCard>);
  expect(screen.queryByRole('button')).toBeNull();
});
