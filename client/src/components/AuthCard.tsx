// The card the signed-out pages share (Login, Registration): the brand,
// a heading and the form, centred on a grey page (docs/design/*.svg).
import { Box, Paper, Typography } from '@mui/material';
import type { ReactNode } from 'react';

export function AuthCard(props: {
  heading: string;
  step?: string; // "Step 1 of 2" above the heading (Registration)
  children: ReactNode;
}) {
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'grey.100', pt: 10 }}>
      <Paper variant="outlined" sx={{ maxWidth: 480, mx: 'auto', p: 4 }}>
        <Typography variant="h6" color="primary" sx={{ mb: 1 }}>
          Web Banking
        </Typography>
        {props.step && (
          <Typography variant="body2" color="text.secondary">
            {props.step}
          </Typography>
        )}
        <Typography variant="h5" component="h1" sx={{ mb: 3 }}>
          {props.heading}
        </Typography>
        {props.children}
      </Paper>
    </Box>
  );
}
