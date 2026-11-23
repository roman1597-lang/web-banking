// D111: the Y2K theme's parody ads: a 468x60 banner per page, two 120x600
// skyscrapers at the sides of wide screens, and a pop-up window in the
// corner with a working [X]. Nothing links anywhere. Classic draws nothing.
import { Box, IconButton } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import { useState } from 'react';
import { POPUP, SKYSCRAPERS, bannerFor, type Ad } from './ads';
import { FLASH_SECONDS, MOVE_SECONDS } from './motion';
import { useThemeName } from './ThemeMode';
import { CALM } from './Y2kParts';

const blink = keyframes`50% { background-color: #ffff00; color: #ff0000; }`;
const dodge = keyframes`50% { transform: translateX(120px); }`; // the piggy runs

const BEVEL = '2px outset #dfdfdf';
const LABEL = { fontSize: 9, color: '#c0c0c0', letterSpacing: 1 };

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

function AdBody(props: { ad: Ad }) {
  return (
    <>
      <Box sx={{ fontWeight: 700, color: '#ffff00' }}>{props.ad.title}</Box>
      <Box sx={{ fontSize: 11, color: '#ffffff' }}>{props.ad.body}</Box>
      <Cta text={props.ad.cta} />
    </>
  );
}

function Banner(props: { ad: Ad }) {
  return (
    <Box aria-hidden sx={{ mx: 'auto', mb: 3, maxWidth: 468 }}>
      <Box sx={LABEL}>ADVERTISEMENT</Box>
      <Box
        sx={{
          position: 'relative',
          overflow: 'hidden',
          height: 60,
          border: BEVEL,
          background: 'linear-gradient(90deg, #800080, #000080)',
          fontSize: 12,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          pl: props.ad.piggy ? 19 : 0, // the piggy's 152 px lane, off the text
        }}
      >
        <AdBody ad={props.ad} />
        {props.ad.piggy && (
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
        )}
      </Box>
    </Box>
  );
}

/** At the page's edges, below the tickers, scrolling with the page;
 * hidden below 1280 px, where they would cover the 960 px column. */
function Skyscrapers() {
  return (
    <>
      {SKYSCRAPERS.map((ad, i) => (
        <Box
          key={ad.title}
          aria-hidden
          sx={{
            display: 'none',
            '@media (min-width: 1280px)': { display: 'flex' },
            position: 'absolute',
            top: 300,
            [i === 0 ? 'left' : 'right']: 16,
            width: 120,
            height: 600,
            flexDirection: 'column',
            justifyContent: 'space-around',
            alignItems: 'center',
            textAlign: 'center',
            p: 1,
            border: BEVEL,
            background: 'linear-gradient(180deg, #008000, #000000)',
            fontSize: 14,
          }}
        >
          <Box sx={LABEL}>ADVERTISEMENT</Box>
          <AdBody ad={ad} />
        </Box>
      ))}
    </>
  );
}

/** A Windows 98 window. An <aside>, not a dialog: it blocks nothing. */
function PopUp(props: { onClose: () => void }) {
  return (
    <Box
      component="aside"
      aria-label="Parody advertisement"
      sx={{ position: 'fixed', right: 16, bottom: 16, width: 220, zIndex: 1200, bgcolor: '#c0c0c0', border: BEVEL }}
    >
      <Box
        sx={{ display: 'flex', alignItems: 'center', px: 1, color: '#ffffff', fontWeight: 700, background: 'linear-gradient(90deg, #000080, #1084d0)' }}
      >
        <Box sx={{ flexGrow: 1 }}>{POPUP.window}</Box>
        <IconButton aria-label="Close ad" size="small" onClick={props.onClose} sx={{ color: '#000000', bgcolor: '#c0c0c0', border: BEVEL, width: 20, height: 20, fontSize: 12 }}>
          X
        </IconButton>
      </Box>
      <Box sx={{ p: 2, textAlign: 'center', color: '#000000' }}>
        <Box sx={{ fontWeight: 700, color: '#000080' }}>{POPUP.title}</Box>
        <Box sx={{ fontSize: 12, my: 1 }}>{POPUP.body}</Box>
        <Cta text={POPUP.cta} />
      </Box>
    </Box>
  );
}

export function Y2kAds(props: { page: string }) {
  const name = useThemeName();
  // Each page mounts its own: the pop-up comes back on the next page,
  // as pop-ups did.
  const [popUpOpen, setPopUpOpen] = useState(true);
  if (name !== 'y2k') return null;
  return (
    <>
      <Banner ad={bannerFor(props.page)} />
      <Skyscrapers />
      {popUpOpen && <PopUp onClose={() => setPopUpOpen(false)} />}
    </>
  );
}
