// D111: the Y2K theme's parody ads: a 468x60 banner, two 120x600
// skyscrapers from 1280 px wide, a Windows 98 pop-up, and a scam pop-up
// (ScamAd.tsx, his pick 2026-11-24, WB-83). Every ad has a
// working [X], and every closed ad comes back with the next one (see
// useRecurringAd); the pop-up counts the closes and mocks you for them.
// Seven ads act out their joke (AdGags.tsx); a pressed banner or skyscraper
// stops rotating. Nothing links anywhere.
// Classic draws nothing.
import { Box } from '@mui/material';
import { useState } from 'react';
import { BANNERS, POPUPS, TOWERS, TOWER_STARTS, TOWER_STRIDE, adAt, bannerStart, closedNote } from './ads';
import { useConfirmClose } from './AdGags';
import { AdBody, BEVEL, CloseX, LABEL } from './AdParts';
import { useThemeName } from './ThemeMode';
import { ScamAd } from './ScamAd';
import { useRecurringAd } from './useRecurringAd';

/** Every slot reports its closes, so the pop-up can count them. Each
 * <aside> gets its own name: ARIA asks for one per landmark of a kind. */
type Slot = { onClosed: () => void };

const centred = { display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' };

function Banner(props: Slot & { start: number }) {
  const slot = useRecurringAd(true, props.onClosed);
  const ad = adAt(BANNERS, props.start, slot.turn);
  return (
    <Box component="aside" aria-label="Banner ad" sx={{ mx: 'auto', mb: 3, maxWidth: 468 }}>
      <Box sx={LABEL}>ADVERTISEMENT</Box>
      {/* Closed, the space stays, so the form below does not jump. */}
      {slot.open ? (
        <Box
          sx={{
            ...centred,
            position: 'relative',
            overflow: 'hidden',
            height: 60,
            border: BEVEL,
            background: 'linear-gradient(90deg, #800080, #000080)',
            fontSize: 12,
            pl: ad.gag === 'piggy' ? 19 : 0, // the piggy's 152 px lane, off the text
          }}
        >
          <AdBody ad={ad} onPlay={slot.hold} />
          <Box sx={{ position: 'absolute', top: 2, right: 2 }}>
            <CloseX label="Close banner ad" onClose={slot.close} />
          </Box>
        </Box>
      ) : (
        <Box sx={{ ...centred, height: 60, border: '1px dashed #808080', color: '#c0c0c0', fontSize: 12 }}>
          This ad was closed. It misses you already.
        </Box>
      )}
    </Box>
  );
}

/** At the page's edges, below the tickers, scrolling with the page;
 * hidden below 1280 px, where it would cover the 960 px column. */
function Skyscraper(props: Slot & { start: number; side: 'left' | 'right' }) {
  const slot = useRecurringAd(true, props.onClosed);
  if (!slot.open) return null;
  const ad = adAt(TOWERS, props.start, slot.turn, TOWER_STRIDE);
  return (
    <Box
      component="aside"
      aria-label={`${props.side === 'left' ? 'Left' : 'Right'} skyscraper ad`}
      sx={{
        ...centred,
        display: 'none',
        '@media (min-width: 1280px)': { display: 'flex' },
        justifyContent: 'space-around',
        position: 'absolute',
        top: 300,
        [props.side]: 16,
        width: 120,
        height: 600,
        textAlign: 'center',
        p: 1,
        border: BEVEL,
        background: 'linear-gradient(180deg, #008000, #000000)',
        fontSize: 14,
      }}
    >
      <Box sx={{ alignSelf: 'flex-end' }}>
        <CloseX label={`Close ${props.side} ad`} onClose={slot.close} />
      </Box>
      <Box sx={LABEL}>ADVERTISEMENT</Box>
      <AdBody ad={ad} onPlay={slot.hold} />
    </Box>
  );
}

/** A Windows 98 window. An <aside>, not a dialog: it blocks nothing.
 * Each comeback sits a little further up and left, like a new window.
 * The Confirm ad's [X] asks first, in place of the ad's text. */
function PopUp(props: Slot & { closes: number }) {
  const slot = useRecurringAd(false, props.onClosed);
  const ad = adAt(POPUPS, 0, slot.turn);
  const confirm = useConfirmClose(ad.gag === 'confirm', slot.close);
  if (!slot.open) return null;
  const offset = 16 + (slot.turn % 3) * 24;
  const note = closedNote(props.closes);
  return (
    <Box
      component="aside"
      aria-label="Pop-up ad"
      sx={{ position: 'fixed', right: offset, bottom: offset, width: 220, zIndex: 1200, bgcolor: '#c0c0c0', border: BEVEL }}
    >
      <Box
        sx={{ display: 'flex', alignItems: 'center', px: 1, color: '#ffffff', fontWeight: 700, background: 'linear-gradient(90deg, #000080, #1084d0)' }}
      >
        <Box sx={{ flexGrow: 1 }}>{ad.window ?? 'Special offer'}</Box>
        <CloseX label="Close pop-up ad" onClose={confirm.onX} />
      </Box>
      {confirm.panel || (
        <Box sx={{ p: 2, textAlign: 'center' }}>
          {note && <Box sx={{ fontSize: 11, color: '#ff0000', mb: 1 }}>{note}</Box>}
          <AdBody ad={ad} dark />
        </Box>
      )}
    </Box>
  );
}

export function Y2kAds(props: { page: string }) {
  const name = useThemeName();
  // Closes on this page, any ad; each page mounts its own count.
  const [closes, setCloses] = useState(0);
  if (name !== 'y2k') return null;
  const onClosed = () => setCloses((n) => n + 1);
  return (
    <>
      <Banner start={bannerStart(props.page)} onClosed={onClosed} />
      <Skyscraper start={TOWER_STARTS[0]!} side="left" onClosed={onClosed} />
      <Skyscraper start={TOWER_STARTS[1]!} side="right" onClosed={onClosed} />
      <PopUp closes={closes} onClosed={onClosed} />
      <ScamAd onClosed={onClosed} />
    </>
  );
}
