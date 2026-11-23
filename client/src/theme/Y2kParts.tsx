// D111: the Y2K theme's moving and boxed parts, placed by Y2kChrome.tsx.
// Speeds come from motion.ts; under prefers-reduced-motion nothing moves.
// aria-hidden marks pure decoration that a screen reader would only repeat.
import { Box } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import { FLASH_SECONDS, MOVE_SECONDS } from './motion';
import { BADGES, PRIZE } from './slogans';

// The text starts one bar-width to the right (paddingLeft 100% is of the
// bar), enters at once, and slides out to the left. Toned down on his ask
// (2026-11-23): only this ticker, the "NEW!" blink and the ad piggy move.
const slide = keyframes`from { transform: translateX(0); } to { transform: translateX(-100%); }`;
const blink = keyframes`50% { opacity: 0; }`;

/** Still text for users who ask the system for less motion (WCAG 2.2.2). */
export const CALM = {
  '@media (prefers-reduced-motion: reduce)': { animation: 'none', paddingLeft: 0 },
};

export const blinking = {
  animation: `${blink} ${FLASH_SECONDS.newBadge}s step-start infinite`,
  ...CALM,
};

export function Ticker(props: { text: string; color: string; bg: string }) {
  return (
    <Box
      aria-hidden
      sx={{
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        bgcolor: props.bg,
        color: props.color,
        fontFamily: 'monospace',
        py: 0.5,
        borderBlock: '2px solid #ff00ff',
      }}
    >
      <Box
        component="span"
        sx={{
          display: 'inline-block',
          pl: '100%',
          animation: `${slide} ${MOVE_SECONDS.ticker}s linear infinite`,
          ...CALM,
        }}
      >
        {props.text}
      </Box>
    </Box>
  );
}

/** Rainbow, italic, outlined, standing still: WordArt on a 1999 homepage. */
export function WordArt(props: { text: string }) {
  return (
    <Box
      aria-hidden
      sx={{
        fontFamily: 'Impact, "Arial Black", sans-serif',
        fontSize: 40,
        fontStyle: 'italic',
        letterSpacing: 2,
        background: 'linear-gradient(90deg, #ff0000, #ffff00, #00ff00, #00ffff, #ff00ff)',
        backgroundClip: 'text',
        WebkitBackgroundClip: 'text',
        color: 'transparent',
        WebkitTextStroke: '1px #ffffff',
      }}
    >
      {props.text}
    </Box>
  );
}

export function PrizeBar() {
  return (
    <Box
      sx={{
        bgcolor: '#ff0000',
        color: '#ffff00',
        fontWeight: 700,
        py: 0.5,
      }}
    >
      {PRIZE}
    </Box>
  );
}

/** A Windows 98 progress bar, stuck at 99% forever. */
export function StuckProgress(props: { label: string }) {
  return (
    <Box aria-hidden sx={{ maxWidth: 480, mx: 'auto', mt: 2, color: '#ffffff', fontSize: 12 }}>
      <Box sx={{ textAlign: 'left' }}>{props.label}</Box>
      <Box sx={{ border: '2px inset #808080', bgcolor: '#c0c0c0', height: 20, p: '2px' }}>
        <Box
          sx={{
            width: '99%',
            height: '100%',
            background: 'repeating-linear-gradient(90deg, #000080 0 12px, transparent 12px 16px)',
          }}
        />
      </Box>
    </Box>
  );
}

const BADGE_COLOURS = ['#ff00ff', '#00ffff', '#ffff00', '#00ff00', '#ff8000'];

/** The 88x31 badges every site wore. */
export function Badges() {
  return (
    <Box aria-hidden sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 1, my: 2 }}>
      {BADGES.map((badge, i) => (
        <Box
          key={badge}
          sx={{
            width: 88,
            height: 31,
            border: '2px outset #dfdfdf',
            bgcolor: '#000000',
            color: BADGE_COLOURS[i % BADGE_COLOURS.length],
            fontFamily: 'Verdana, sans-serif',
            fontSize: 9,
            fontWeight: 700,
            lineHeight: '11px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
          }}
        >
          {badge}
        </Box>
      ))}
    </Box>
  );
}
