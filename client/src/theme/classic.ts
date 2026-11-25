// D111 + WB-102 (his picks 2026-11-25): the classic look, with the polish
// of today's tech brands: frosted-glass cards over a light pastel aurora,
// the system's own UI font, indigo accents and quiet motion. Cards rise
// in, table rows follow one by one, buttons lift on hover and press in on
// a click, fields glow on focus, and the aurora drifts. Every motion sits
// inside MOTION, so a device set to reduce motion gets none; text keeps
// 4.5:1 contrast on the darkest glass (classic.test.ts). The Y2K look is
// in themes.ts.
import { createTheme, keyframes } from '@mui/material/styles';

/** Motion only for users who have not asked the system for less. */
export const MOTION = '@media (prefers-reduced-motion: no-preference)';

/** Every ink that sits on the glass; the contrast test checks each one.
 * success = received amounts, error = field messages: darker than MUI's
 * own, which fall to about 4:1 on the glass. */
export const INK = {
  text: '#0f172a', muted: '#475569', primary: '#4f46e5', primaryDark: '#4338ca', success: '#166534', error: '#b91c1c',
  deep: '#3730a3', // the brand headline's gradient end, on the bare aurora
};

/** The page under the aurora, and the aurora's three soft lights. */
export const PAGE = '#f6f7fb';
export const LIGHTS = [
  { rgb: [99, 102, 241] as [number, number, number], alpha: 0.42, at: '44rem 34rem at 6% -6%' },
  { rgb: [14, 165, 233] as [number, number, number], alpha: 0.34, at: '40rem 32rem at 98% 6%' },
  { rgb: [168, 85, 247] as [number, number, number], alpha: 0.3, at: '48rem 36rem at 50% 110%' },
];

/** How white a card's glass is, and a field's on top of it. The border
 * is dark enough for 3:1 (WCAG 1.4.11); MUI's default grey is 1.7:1. */
export const GLASS_ALPHA = 0.72;
export const FIELD = { alpha: 0.85, border: '#7c8799' };

const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
const rise = keyframes({ from: { opacity: 0, transform: 'translateY(14px)' }, to: { opacity: 1, transform: 'none' } });
const drift = keyframes({ to: { transform: 'translate3d(-3%, 2%, 0) scale(1.08)' } });

const AURORA = LIGHTS.map((l) => `radial-gradient(${l.at}, rgba(${l.rgb.join(', ')}, ${l.alpha}), transparent 65%)`).join(', ');
/** Frosted glass: cards, the app bar, the brand panel's tiles. */
export const GLASS = {
  backgroundColor: `rgba(255, 255, 255, ${GLASS_ALPHA})`,
  backdropFilter: 'blur(20px) saturate(160%)',
  border: '1px solid rgba(255, 255, 255, 0.8)',
};
const SHADOW = '0 1px 2px rgba(15, 23, 42, 0.04), 0 16px 48px -16px rgba(15, 23, 42, 0.18)';
const GLOW = 'rgba(79, 70, 229, 0.15)'; // the indigo halo of a focused field
const RING = 'rgba(79, 70, 229, 0.5)'; // the keyboard focus ring

// Each table row starts 40 ms after the one above it: 10 rows in 0.4 s.
const STAGGER = Object.fromEntries(
  Array.from({ length: 10 }, (_, i) => [`&:nth-of-type(${i + 1})`, { animationDelay: `${i * 40}ms` }]),
);

export const classicTheme = createTheme({
  shape: { borderRadius: 12 },
  palette: {
    primary: { main: INK.primary, dark: INK.primaryDark },
    success: { main: INK.success },
    error: { main: INK.error },
    text: { primary: INK.text, secondary: INK.muted },
    // transparent: the layouts' page box lets the body's aurora through
    background: { default: 'transparent' },
  },
  typography: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    // The balance (the only h4): ink to indigo, both 4.5:1 on the glass.
    h4: {
      fontWeight: 750, letterSpacing: '-0.03em', color: 'transparent', backgroundClip: 'text', WebkitBackgroundClip: 'text',
      backgroundImage: `linear-gradient(120deg, ${INK.text} 35%, ${INK.primaryDark})`,
    },
    h5: { fontWeight: 700, letterSpacing: '-0.02em' },
    h6: { fontWeight: 650, letterSpacing: '-0.01em' },
    button: { textTransform: 'none', fontWeight: 600 }, // sentence case (design.md, section 3)
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { backgroundColor: PAGE, WebkitFontSmoothing: 'antialiased' },
        // The aurora: a layer behind everything, drifting for 24 s, then back.
        'body::before': {
          content: '""', position: 'fixed', inset: '-10%', zIndex: -1, pointerEvents: 'none', backgroundImage: AURORA,
          [MOTION]: { animation: `${drift} 24s ${EASE} infinite alternate` },
        },
        '::selection': { backgroundColor: 'rgba(79, 70, 229, 0.18)' },
      },
    },
    MuiPaper: {
      styleOverrides: {
        outlined: {
          ...GLASS, borderRadius: 20, boxShadow: SHADOW,
          [MOTION]: { animation: `${rise} 0.6s ${EASE} both` },
        },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: { ...GLASS, backgroundColor: 'rgba(255, 255, 255, 0.6)', color: INK.text, borderWidth: '0 0 1px', borderColor: 'rgba(15, 23, 42, 0.08)' },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 12,
          '&.Mui-focusVisible': { outline: `3px solid ${RING}`, outlineOffset: 2 },
          [MOTION]: {
            transition: `transform 0.18s ${EASE}, box-shadow 0.18s ${EASE}`,
            '&:hover': { transform: 'translateY(-1px)' },
            '&:active': { transform: 'scale(0.98)' },
          },
        },
        contained: {
          backgroundImage: `linear-gradient(135deg, ${INK.primary}, ${INK.primaryDark})`,
          boxShadow: '0 6px 16px -6px rgba(79, 70, 229, 0.5)',
          '&:hover': { boxShadow: '0 10px 24px -8px rgba(79, 70, 229, 0.6)' },
          '&.Mui-disabled': { backgroundImage: 'none', boxShadow: 'none' },
        },
        outlined: { backgroundColor: 'rgba(255, 255, 255, 0.55)', borderColor: FIELD.border },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 12, backgroundColor: `rgba(255, 255, 255, ${FIELD.alpha})`,
          '&.Mui-focused': { boxShadow: `0 0 0 4px ${GLOW}` },
          [MOTION]: { transition: 'box-shadow 0.2s ease' },
        },
        notchedOutline: { borderColor: FIELD.border },
      },
    },
    MuiAlert: { styleOverrides: { root: { borderRadius: 12 } } },
    MuiTableCell: {
      styleOverrides: {
        // Phones: narrower cells, so the 3 columns fit 375 px.
        root: ({ theme }) => ({ borderColor: 'rgba(15, 23, 42, 0.08)', [theme.breakpoints.down('sm')]: { paddingLeft: 6, paddingRight: 6 } }),
        head: { color: INK.muted, fontWeight: 600 },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          '&:hover': { backgroundColor: 'rgba(79, 70, 229, 0.04)' },
          '.MuiTableBody-root > &': { ...STAGGER, [MOTION]: { animation: `${rise} 0.5s ${EASE} both` } },
        },
      },
    },
  },
});
