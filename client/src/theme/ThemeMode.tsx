// D111: holds the theme pick and hands MUI the matching theme. The pick is
// saved in localStorage on each click, so it survives a reload.
import { Box, Button, CssBaseline, ThemeProvider } from '@mui/material';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { STORAGE_KEY, type ThemeName, pickTheme } from './mode';
import { classicTheme, y2kTheme } from './themes';

type Mode = { name: ThemeName; toggle: () => void };

// null outside the provider: page tests render pages without it, and the
// switch then draws nothing instead of a button that does nothing.
const ModeContext = createContext<Mode | null>(null);

// localStorage throws when the browser blocks storage: the pick then
// lasts this visit only.
function readSaved(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function save(name: ThemeName) {
  try {
    localStorage.setItem(STORAGE_KEY, name);
  } catch {
    // storage blocked: keep the pick in memory only
  }
}

export function ThemeModeProvider(props: { children: ReactNode }) {
  const [name, setName] = useState<ThemeName>(() =>
    pickTheme(window.location.search, readSaved()),
  );
  function toggle() {
    const next = name === 'y2k' ? 'classic' : 'y2k';
    save(next);
    setName(next);
  }
  return (
    <ModeContext value={{ name, toggle }}>
      <ThemeProvider theme={name === 'y2k' ? y2kTheme : classicTheme}>
        <CssBaseline />
        {props.children}
      </ThemeProvider>
    </ModeContext>
  );
}

/** The current look; classic outside the provider. */
export function useThemeName(): ThemeName {
  return useContext(ModeContext)?.name ?? 'classic';
}

/** Flips the theme; null outside the provider. */
export function useThemeToggle(): (() => void) | null {
  return useContext(ModeContext)?.toggle ?? null;
}

/** The header switch, in Y2K only: "Back to 2026". Classic has no button
 * since 2026-11-26 (his ask): its way in is SecretWord. */
export function ThemeToggle() {
  const mode = useContext(ModeContext);
  if (mode?.name !== 'y2k') return null;
  return (
    <Button size="small" color="inherit" onClick={mode.toggle}>
      Back to 2026
    </Button>
  );
}

// Looks like the words around it: no background, border, underline or
// pointer; it takes the font and the gradient ink of its heading. A
// keyboard still reaches it, and focus shows an outline in the theme's
// primary (not currentColor: a gradient heading's ink is transparent).
const HIDDEN = {
  all: 'inherit', display: 'inline', p: 0, m: 0, border: 0, background: 'none', cursor: 'text',
  '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
};

/** The secret way into Y2K: a word of a classic heading that is a button.
 * Outside the provider, or already in Y2K, it is the plain word. */
export function SecretWord(props: { word: string }) {
  const mode = useContext(ModeContext);
  if (mode?.name !== 'classic') return <>{props.word}</>;
  return (
    <Box component="button" type="button" onClick={mode.toggle} sx={HIDDEN}>
      {props.word}
    </Box>
  );
}
