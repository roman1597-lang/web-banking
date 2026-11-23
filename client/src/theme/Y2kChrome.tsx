// D111: the Y2K theme's parody frame. Above the page: a WordArt welcome,
// two tickers (cliches, e-stocks), a prize bar, the page's slogan with
// blinking "NEW!" and "HOT!", and a progress bar stuck at 99%. Below it:
// an under-construction stripe, the mission statement, 88x31 badges, a
// hit counter and a 1999 footer. Classic draws nothing here.
import { Box, Typography } from '@mui/material';
import {
  FINE_PRINT,
  FOOTER,
  HIT_COUNT,
  LOADING,
  MISSION,
  STOCKS,
  TICKER,
  WELCOME,
  type Slogan,
} from './slogans';
import { useThemeName } from './ThemeMode';
import { Badges, PrizeBar, StuckProgress, Ticker, WordArt, blinking } from './Y2kParts';

export function Y2kTop(props: { slogan: Slogan }) {
  if (useThemeName() !== 'y2k') return null;
  return (
    <Box sx={{ textAlign: 'center', mb: 3 }}>
      <WordArt text={WELCOME} />
      <Ticker text={TICKER} color="#00ff00" bg="#000000" />
      <Ticker text={STOCKS} back color="#ffff00" bg="#000080" />
      <PrizeBar />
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
      <StuckProgress label={LOADING} />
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
      <Typography
        sx={{ maxWidth: 640, mx: 'auto', p: 2, border: '3px double #ffff00', fontFamily: '"Times New Roman", serif', fontStyle: 'italic' }}
      >
        {MISSION}
      </Typography>
      <Badges />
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
