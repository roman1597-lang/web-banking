// D111: the pieces every parody ad shares: its text, a fake button that
// blinks, the punchable piggy, and the one real control, its [X].
import { Box, IconButton } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import type { Ad } from './ads';
import { FLASH_SECONDS, MOVE_SECONDS } from './motion';
import { CALM } from './Y2kParts';

const blink = keyframes`50% { background-color: #ffff00; color: #ff0000; }`;
const dodge = keyframes`50% { transform: translateX(120px); }`; // the piggy runs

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
        animation: `${blink} ${FLASH_SECONDS.adButton}s step-start infinite`,
        ...CALM,
      }}
    >
      {props.text}
    </Box>
  );
}

export function AdBody(props: { ad: Ad; dark?: boolean }) {
  return (
    <>
      <Box sx={{ fontWeight: 700, color: props.dark ? '#000080' : '#ffff00' }}>{props.ad.title}</Box>
      <Box sx={{ fontSize: 11, my: props.dark ? 0.5 : 0, color: props.dark ? '#000000' : '#ffffff' }}>{props.ad.body}</Box>
      <Cta text={props.ad.cta} />
    </>
  );
}

export function Piggy() {
  return (
    <Box
      sx={{
        position: 'absolute',
        left: 8,
        top: 14,
        width: 28,
        height: 28,
        borderRadius: '50%',
        bgcolor: '#ff99cc',
        fontSize: 10,
        lineHeight: '28px',
        animation: `${dodge} ${MOVE_SECONDS.piggy}s ease-in-out infinite`,
        ...CALM,
      }}
    >
      (oo)
    </Box>
  );
}

/** The ad's one real control: a button, so a keyboard can close it too.
 * Its name says which ad ("Close banner ad"). */
export function CloseX(props: { label: string; onClose: () => void }) {
  return (
    <IconButton
      aria-label={props.label}
      size="small"
      onClick={props.onClose}
      sx={{ color: '#000000', bgcolor: '#c0c0c0', border: BEVEL, borderRadius: 0, width: 20, height: 20, fontSize: 12 }}
    >
      X
    </IconButton>
  );
}
