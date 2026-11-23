// D111: holds the theme pick and hands MUI the matching theme. The pick is
// saved in localStorage on each click, so it survives a reload.
import { Button, CssBaseline, ThemeProvider } from '@mui/material';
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

/** The switch: "Party like it's 1999" in classic, "Back to 2026" in Y2K. */
export function ThemeToggle() {
  const mode = useContext(ModeContext);
  if (!mode) return null;
  return (
    <Button size="small" color="inherit" onClick={mode.toggle}>
      {mode.name === 'y2k' ? 'Back to 2026' : "Party like it's 1999"}
    </Button>
  );
}
