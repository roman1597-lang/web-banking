// The card the signed-out pages share (Login, Registration): the brand,
// a heading and the form, centred on a grey page (docs/design/*.svg).
// The theme switch (D111) sits beside the brand; the Y2K theme adds its
// parody frame and ads around the card.
import { Box, Paper, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { sloganFor } from '../theme/slogans';
import { ThemeToggle } from '../theme/ThemeMode';
import { Y2kAds } from '../theme/Y2kAds';
import { Y2kBottom, Y2kTop } from '../theme/Y2kChrome';
import { NativeAd, PresentedBy } from '../theme/Y2kSponsored';

export function AuthCard(props: {
  heading: string;
  step?: string; // "Step 1 of 2" above the heading (Registration)
  children: ReactNode;
}) {
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', pt: 10, px: 2 }}>
      <Y2kTop slogan={sloganFor(props.heading)} />
      <Y2kAds page={props.heading} />
      <Paper variant="outlined" sx={{ maxWidth: 480, mx: 'auto', p: 4 }}>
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
      <Y2kBottom />
    </Box>
  );
}
