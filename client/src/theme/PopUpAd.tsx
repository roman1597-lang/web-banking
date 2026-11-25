// D111 (his picks 2026-11-25, WB-94): the bottom-right pop-up shows an ad
// of today (copy in popups.ts) in a Windows 98 window like the scam pop-up
// (WB-95): the ad's label in the title bar, the [X], a sunken white page.
// Since WB-101 each ad has a layout of its own (PopUpLooks.tsx). Nothing
// in it is a button or a link but its [X].
import { Box } from '@mui/material';
import { BEVEL, CloseX } from './AdParts';
import { FONT, PopUpBody, RED, SUNKEN } from './PopUpLooks';
import type { PopAd } from './popups';

/** The window: the ad's label ("Sponsored", "Ad", "Paid partnership") in
 * the title bar, the [X], the pop-up's note on closed ads, then the ad. */
export function PopUpAd(props: { ad: PopAd; note: string; onClose: () => void }) {
  const { ad } = props;
  const bar = { display: 'flex', alignItems: 'center', px: 1, color: '#ffffff', fontWeight: 700, fontSize: 13, background: 'linear-gradient(90deg, #000080, #1084d0)' };
  return (
    <Box sx={{ bgcolor: '#c0c0c0', border: BEVEL, fontFamily: FONT }}>
      <Box sx={bar}>
        <Box sx={{ flexGrow: 1 }}>{ad.label}</Box>
        <CloseX label="Close pop-up ad" onClose={props.onClose} />
      </Box>
      <Box sx={{ m: 0.5, p: 1, bgcolor: '#ffffff', color: '#000000', border: SUNKEN }}>
        {props.note && <Box sx={{ fontSize: 10, color: RED, mb: 0.5 }}>{props.note}</Box>}
        <PopUpBody ad={ad} />
      </Box>
    </Box>
  );
}
