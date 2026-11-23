// D111: the Y2K theme's sponsored content inside the pages (copy in
// sponsors.ts). Each piece draws nothing in classic.
import { Box, Button, Typography } from '@mui/material';
import { BALANCE_SPONSOR, COOKIE_LINES, COUPON, PRESENTED_BY, nativeFor } from './sponsors';
import { useThemeName } from './ThemeMode';
import { useRecurringAd } from './useRecurringAd';

const useY2k = () => useThemeName() === 'y2k';

/** A small line under the brand. */
export function PresentedBy() {
  if (!useY2k()) return null;
  return (
    <Typography variant="caption" component="p" sx={{ fontStyle: 'italic', opacity: 0.85 }}>
      {PRESENTED_BY}
    </Typography>
  );
}

/** A classified ad dressed as part of the page, the way native ads are. */
export function NativeAd(props: { page: string }) {
  if (!useY2k()) return null;
  const ad = nativeFor(props.page);
  return (
    <Box
      component="aside"
      aria-label="Sponsored note"
      sx={{
        mt: 3,
        p: 2,
        bgcolor: '#fffbe6',
        color: '#000000',
        border: '2px dashed #808080',
        fontFamily: '"Times New Roman", Times, serif',
        textAlign: 'left',
      }}
    >
      <Box sx={{ fontSize: 10, letterSpacing: 2, color: '#808080' }}>SPONSORED</Box>
      <Box sx={{ fontWeight: 700 }}>{ad.title}</Box>
      <Box sx={{ fontSize: 14 }}>{ad.body}</Box>
      <Box component="span" sx={{ fontSize: 13, color: '#0000ee', textDecoration: 'underline' }}>
        {ad.cta} &gt;&gt;
      </Box>
    </Box>
  );
}

/** Under the balance, in small print: the balance itself never changes. */
export function BalanceSponsor() {
  if (!useY2k()) return null;
  return (
    <Typography variant="caption" component="p" sx={{ fontStyle: 'italic', color: 'text.secondary' }}>
      {BALANCE_SPONSOR}
    </Typography>
  );
}

/** A newspaper coupon, dashed for scissors, tilted as if half torn out. */
export function Coupon() {
  return (
    <Box
      component="aside"
      aria-label="Coupon ad"
      sx={{
        display: 'inline-block',
        my: 2,
        p: 2,
        maxWidth: 360,
        border: '3px dashed #000000',
        bgcolor: '#ffffcc',
        color: '#000000',
        transform: 'rotate(-2deg)',
      }}
    >
      <Box sx={{ fontWeight: 700 }}>✂ {COUPON.title} ✂</Box>
      <Box sx={{ fontSize: 13 }}>{COUPON.body}</Box>
    </Box>
  );
}

/** A cookie notice, bottom left, 220 px so it clears the 960 px column at
 * 1440 px. Both buttons accept (that is the joke), and it comes back
 * asking again, a little worse each time. */
export function CookieBar(props: { onClosed: () => void }) {
  const slot = useRecurringAd(false, props.onClosed);
  if (!slot.open) return null;
  return (
    <Box
      component="aside"
      aria-label="Cookie notice ad"
      sx={{
        position: 'fixed',
        left: 16,
        bottom: 16,
        zIndex: 1200,
        width: 220,
        p: 1.5,
        bgcolor: '#000080',
        color: '#ffffff',
        border: '2px outset #dfdfdf',
        fontSize: 12,
      }}
    >
      <Box sx={{ mb: 1 }}>{COOKIE_LINES[slot.turn % COOKIE_LINES.length]}</Box>
      <Button size="small" variant="contained" onClick={slot.close} sx={{ mr: 1, mb: 0.5 }}>
        Accept all
      </Button>
      <Button size="small" variant="contained" onClick={slot.close} sx={{ mb: 0.5 }}>
        Accept all anyway
      </Button>
    </Box>
  );
}
