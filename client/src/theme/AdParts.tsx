// D111: the pieces every parody ad shares: its text, a fake button, and
// its [X]. An ad that acts out its joke gets real buttons (AdGags.tsx).
import { Box, IconButton } from '@mui/material';
import type { Ad } from './ads';
import { GAGS } from './AdGags';

export const BEVEL = '2px outset #dfdfdf';
export const LABEL = { fontSize: 9, color: '#c0c0c0', letterSpacing: 1 };

/** A fake button: a span, since an ad that links nowhere has no action. */
function Cta(props: { text: string }) {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-block',
        border: BEVEL,
        bgcolor: '#ff0000',
        color: '#ffff00',
        fontWeight: 700,
        px: 1,
      }}
    >
      {props.text}
    </Box>
  );
}

/** `onPlay`: a press on an acting ad, so its banner stops rotating. */
export function AdBody(props: { ad: Ad; dark?: boolean; onPlay?: () => void }) {
  const { ad, dark } = props;
  const Gag = ad.gag ? GAGS[ad.gag] : undefined;
  const text = <Box sx={{ fontSize: 11, my: dark ? 0.5 : 0, color: dark ? '#000000' : '#ffffff' }}>{ad.body}</Box>;
  return (
    <>
      <Box sx={{ fontWeight: 700, color: dark ? '#000080' : '#ffff00' }}>{ad.title}</Box>
      {Gag ? <Gag dark={dark} onPlay={props.onPlay} /> : <>{text}<Cta text={ad.cta} /></>}
    </>
  );
}

/** Every ad's [X]: a button, so a keyboard can close it too.
 * Its name says which ad ("Close banner ad"). `flat`: today's thin ✕
 * (PopUpAd.tsx) in place of the Windows 98 one. */
export function CloseX(props: { label: string; onClose: () => void; flat?: boolean }) {
  const look = props.flat
    ? { color: '#6b6b6b', bgcolor: 'transparent', border: 0, borderRadius: '50%' }
    : { color: '#000000', bgcolor: '#c0c0c0', border: BEVEL, borderRadius: 0 };
  return (
    <IconButton aria-label={props.label} size="small" onClick={props.onClose} sx={{ ...look, width: 20, height: 20, fontSize: 12 }}>
      {props.flat ? '✕' : 'X'}
    </IconButton>
  );
}
