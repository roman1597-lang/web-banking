// The card the signed-out pages share (Login, Registration): the brand,
// a heading and the form, centred on the page (docs/design/*.svg).
// The theme switch (D111) sits beside the brand; the Y2K theme adds its
// parody frame and ads around the card. The classic look (WB-102) puts
// the brand panel beside the card: on its left from 900 px, under it on a
// phone. The card comes first in the page, so it is read first.
import { Box, Paper, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { sloganFor } from '../theme/slogans';
import { BrandPanel } from '../theme/BrandPanel';
import { ThemeToggle, useThemeName } from '../theme/ThemeMode';
import { Y2kAds } from '../theme/Y2kAds';
import { Y2kBottom, Y2kTop } from '../theme/Y2kChrome';
import { NativeAd, PresentedBy } from '../theme/Y2kSponsored';

// Two columns from md (900 px): the panel, then the 440 px card.
const SPLIT = {
  maxWidth: 1120, mx: 'auto', display: 'grid', gap: { xs: 6, md: 8 }, alignItems: 'center',
  gridTemplateColumns: { md: 'minmax(0, 1fr) 440px' },
};

export function AuthCard(props: {
  heading: string;
  step?: string; // "Step 1 of 2" above the heading (Registration)
  children: ReactNode;
}) {
  const classic = useThemeName() === 'classic';
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', pt: classic ? { xs: 4, md: 12 } : 10, pb: classic ? 6 : 0, px: 2 }}>
      <Y2kTop slogan={sloganFor(props.heading)} />
      <Y2kAds page={props.heading} />
      <Box sx={classic ? SPLIT : undefined}>
        <Paper variant="outlined" sx={{ maxWidth: 480, width: '100%', mx: 'auto', p: { xs: 3, sm: 4 } }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
            <Typography variant="h6" color="primary">
              Web Banking
            </Typography>
            <ThemeToggle />
          </Box>
          <PresentedBy />
          {props.step && (
            <Typography variant="body2" color="text.secondary">
              {props.step}
            </Typography>
          )}
          <Typography variant="h5" component="h1" sx={{ mb: 3 }}>
            {props.heading}
          </Typography>
          {props.children}
          <NativeAd page={props.heading} />
        </Paper>
        {classic && <BrandPanel sx={{ order: { md: -1 } }} />}
      </Box>
      <Y2kBottom />
    </Box>
  );
}
