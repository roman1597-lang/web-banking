// D111: the Y2K theme's parody frame. Above the page: a scrolling ticker
// and a slogan with a blinking "NEW!". Below it: an under-construction
// stripe, a hit counter and a 1999 footer. Classic draws nothing here.
import { Box, Typography } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import { FOOTER, HIT_COUNT, TICKER, type Slogan } from './slogans';
import { useThemeName } from './ThemeMode';

// The ticker's text starts one bar-width to the right (paddingLeft 100%
// is of the bar), so it enters at once, then slides out to the left.
const scroll = keyframes`
  from { transform: translateX(0); }
  to { transform: translateX(-100%); }
`;
const blink = keyframes`50% { opacity: 0; }`;

// Users who ask the system for less motion get still text (WCAG 2.2.2:
// moving content must be stoppable; the switch back to 2026 does it too).
const CALM = {
  '@media (prefers-reduced-motion: reduce)': { animation: 'none', paddingLeft: 0 },
};

export function Y2kTop(props: { slogan: Slogan }) {
  if (useThemeName() !== 'y2k') return null;
  return (
    <Box sx={{ textAlign: 'center', mb: 3 }}>
      {/* aria-hidden: decoration that a screen reader would read on a loop */}
      <Box
        aria-hidden
        sx={{
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          bgcolor: '#000000',
          color: '#00ff00',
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
            animation: `${scroll} 40s linear infinite`,
            ...CALM,
          }}
        >
          {TICKER}
        </Box>
      </Box>
      <Typography variant="h5" component="p" sx={{ color: '#ffff00', mt: 2, textShadow: '2px 2px #ff00ff' }}>
        <Box
          component="span"
          sx={{ color: '#ff0000', mr: 1, animation: `${blink} 1s step-start infinite`, ...CALM }}
        >
          NEW!
        </Box>
        <span>{props.slogan.headline}</span>
      </Typography>
      <Typography variant="body2" sx={{ color: '#00ffff' }}>
        {props.slogan.small}
      </Typography>
    </Box>
  );
}

export function Y2kBottom() {
  if (useThemeName() !== 'y2k') return null;
  return (
    <Box component="footer" sx={{ textAlign: 'center', color: '#ffffff', mt: 4, pb: 4 }}>
      <Box
        sx={{
          background: 'repeating-linear-gradient(45deg, #ffcc00 0 16px, #000000 16px 32px)',
          py: 1,
          mb: 2,
        }}
      >
        <Box component="span" sx={{ bgcolor: '#ffcc00', color: '#000000', px: 1, fontWeight: 700 }}>
          {FOOTER.construction}
        </Box>
      </Box>
      <Typography variant="body2">
        You are visitor number{' '}
        <Box
          component="span"
          sx={{ fontFamily: 'monospace', bgcolor: '#000000', color: '#00ff00', px: 0.5, letterSpacing: 2 }}
        >
          {HIT_COUNT}
        </Box>
      </Typography>
      <Typography variant="body2">{FOOTER.bestViewed}</Typography>
      <Typography variant="body2" sx={{ color: '#ffff00' }}>
        {FOOTER.links}
      </Typography>
      <Typography variant="caption" component="p">
        {FOOTER.credits}
      </Typography>
      <Typography variant="caption" component="p" sx={{ color: '#c0c0c0' }}>
        {FOOTER.disclaimer}
      </Typography>
    </Box>
  );
}
