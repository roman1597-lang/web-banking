// D111: the Y2K theme's parody frame. Above the page: a WordArt welcome,
// a ticker of cliches, and the page's slogan with blinking "NEW!" and
// "HOT!" and fine print (calmer since 2026-11-23: no prize bar, no stuck
// progress bar). Below it: the mission statement, 88x31 badges, a hit
// counter and a 1999 footer (no under-construction stripe since
// 2026-11-24, his ask, WB-83). On top since 2026-11-26: the secret-found
// banner with a way back to classic. Classic draws nothing here.
import { Box, Button, Typography } from '@mui/material';
import { FINE_PRINT, FOOTER, HIT_COUNT, MISSION, SECRET, TICKER, WELCOME, type Slogan } from './slogans';
import { useThemeName, useThemeToggle } from './ThemeMode';
import { Badges, Ticker, WordArt, blinking } from './Y2kParts';
import { Coupon } from './Y2kSponsored';

/** "SECRET FOUND!!!" and a big button back to classic. */
function SecretBanner() {
  const toggle = useThemeToggle();
  return (
    <Box
      component="section"
      aria-label="Secret found"
      sx={{ mb: 2, p: 1.5, bgcolor: '#000000', color: '#ffff00', border: '3px dashed #ff00ff' }}
    >
      <Typography sx={{ fontWeight: 700, fontSize: 20, ...blinking }}>{SECRET.title}</Typography>
      <Typography variant="body2" sx={{ color: '#00ffff', mb: 1 }}>
        {SECRET.body}
      </Typography>
      {toggle && (
        <Button variant="contained" size="large" onClick={toggle}>
          {SECRET.back}
        </Button>
      )}
    </Box>
  );
}

export function Y2kTop(props: { slogan: Slogan }) {
  if (useThemeName() !== 'y2k') return null;
  return (
    <Box sx={{ textAlign: 'center', mb: 3 }}>
      <SecretBanner />
      <WordArt text={WELCOME} />
      <Ticker text={TICKER} color="#00ff00" bg="#000000" />
      <Typography variant="h5" component="p" sx={{ color: '#ffff00', mt: 2, textShadow: '2px 2px #ff00ff' }}>
        <Box component="span" sx={{ color: '#ff0000', mr: 1, ...blinking }}>
          NEW!
        </Box>
        <span>{props.slogan.headline}</span>
        <Box
          component="span"
          sx={{ display: 'inline-block', bgcolor: '#ff0000', color: '#ffff00', ml: 1, px: 0.5, transform: 'rotate(-12deg)' }}
        >
          HOT!
        </Box>
      </Typography>
      <Typography variant="body2" sx={{ color: '#00ffff' }}>
        {props.slogan.small}
      </Typography>
      <Typography variant="caption" component="p" sx={{ color: '#c0c0c0' }}>
        {FINE_PRINT}
      </Typography>
    </Box>
  );
}

export function Y2kBottom() {
  if (useThemeName() !== 'y2k') return null;
  return (
    <Box component="footer" sx={{ textAlign: 'center', color: '#ffffff', mt: 4, pb: 4 }}>
      <Typography
        sx={{ maxWidth: 640, mx: 'auto', p: 2, border: '3px double #ffff00', fontFamily: '"Times New Roman", serif', fontStyle: 'italic' }}
      >
        {MISSION}
      </Typography>
      <Badges />
      <Coupon />
      <Typography variant="body2">
        You are visitor number{' '}
        <Box
          component="span"
          sx={{ fontFamily: 'monospace', bgcolor: '#000000', color: '#00ff00', px: 0.5, letterSpacing: 2 }}
        >
          {HIT_COUNT}
        </Box>{' '}
        {FOOTER.counterNote}
      </Typography>
      <Typography variant="body2">{FOOTER.bestViewed}</Typography>
      <Typography variant="body2" sx={{ color: '#00ffff' }}>
        {FOOTER.versions}
      </Typography>
      <Typography variant="body2" sx={{ color: '#ffff00' }}>
        {FOOTER.links}
      </Typography>
      <Typography variant="body2" sx={{ color: '#ff00ff' }}>
        {FOOTER.updated}
      </Typography>
      <Typography variant="body2" sx={{ fontStyle: 'italic' }}>
        {FOOTER.press}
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
