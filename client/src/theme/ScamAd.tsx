// D111 (WB-83, his pick 2026-11-24): a satire scam pop-up, bottom left,
// in place of the cookie notice. Each comeback brings the next scam
// (scams.ts). Its two buttons only close it or play the joke: the bait
// swaps the pitch for the catch. Nothing new moves (themes.test.ts), and
// there is no field and no link: nothing to type, nowhere to go.
import { Box } from '@mui/material';
import { useState } from 'react';
import { Press } from './AdGags';
import { BEVEL, CloseX } from './AdParts';
import { scamAt, type Scam } from './scams';
import { useRecurringAd } from './useRecurringAd';

/** The pitch and its bait; once pressed, the catch. role="status" has a
 * screen reader say the swap. */
function Pitch(props: { scam: Scam }) {
  const { scam } = props;
  const [caught, setCaught] = useState(false);
  return (
    <Box sx={{ p: 1.5, textAlign: 'center', fontSize: 12 }}>
      <Box sx={{ fontWeight: 700, color: '#800000', mb: 0.5 }}>{scam.title}</Box>
      <Box role="status">{caught ? scam.reveal : scam.body}</Box>
      {!caught && (
        <Press onClick={() => setCaught(true)} sx={{ mt: 1, bgcolor: '#ff0000', color: '#ffff00', fontWeight: 700 }}>
          {scam.bait}
        </Press>
      )}
    </Box>
  );
}

/** A Windows 98 window, 220 px wide like the pop-up. An <aside>, not a
 * dialog: it blocks nothing. */
export function ScamAd(props: { onClosed: () => void }) {
  const slot = useRecurringAd(false, props.onClosed);
  if (!slot.open) return null;
  const scam = scamAt(slot.turn);
  return (
    <Box
      component="aside"
      aria-label="Scam ad"
      sx={{ position: 'fixed', left: 16, bottom: 16, zIndex: 1200, width: 220, bgcolor: '#c0c0c0', color: '#000000', border: BEVEL }}
    >
      <Box
        sx={{ display: 'flex', alignItems: 'center', px: 1, color: '#ffffff', fontWeight: 700, background: 'linear-gradient(90deg, #800000, #d01010)' }}
      >
        <Box sx={{ flexGrow: 1 }}>{scam.window}</Box>
        <CloseX label="Close scam ad" onClose={slot.close} />
      </Box>
      {/* [X] unmounts the window, Pitch with it, so the next scam starts
          at its pitch: no key needed (review of this PR). */}
      <Pitch scam={scam} />
    </Box>
  );
}
