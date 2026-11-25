// D111 (his pick 2026-11-25, WB-101): the six layouts of the bottom-right
// pop-up's ads (copy in popups.ts; the window is PopUpAd.tsx), built from
// the tricks of real clickbait: a red circle and arrow, a "SHOCKING"
// sticker, a 2x2 grid, a play button on a still, a before/after split, a
// stamp, a starburst, a flash-sale bar. The "buttons" are spans. Emoji
// stand in for photos and every drawn mark is aria-hidden, so a screen
// reader reads the words only. Nothing moves: the tilts are fixed.
import { Box } from '@mui/material';
import type { ReactNode } from 'react';
import { formatShekels } from '../api/money';
import { BEVEL } from './AdParts';
import { discountText, type PopAd } from './popups';

export const FONT = 'Tahoma, Verdana, "Segoe UI", sans-serif';
const SMALL = { fontSize: 10, color: '#555555' };
export const RED = '#cc0c39';
const NAVY = '#000080';
export const SUNKEN = '2px inset #808080';
const at = (place: object) => ({ position: 'absolute', ...place }) as const;
// A 9-point starburst, the "-93%" price sticker of every shop window.
const BURST =
  'polygon(50% 0, 61% 18%, 82% 10%, 79% 32%, 100% 40%, 84% 56%, 96% 76%, 74% 78%, 68% 100%, 50% 86%, 32% 100%, 26% 78%, 4% 76%, 16% 56%, 0 40%, 21% 32%, 18% 10%, 39% 18%)';

/** A sunken "photo": an emoji, with the ad's marks drawn over it; `lift`
 * keeps the emoji above a caption strip. */
function Photo(props: { emoji: string; h: number; size?: number; lift?: number; bg?: string; children?: ReactNode }) {
  const box = { position: 'relative', height: props.h, border: SUNKEN, bgcolor: props.bg ?? '#e8e8e8', overflow: 'hidden' };
  const centre = { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', pb: `${props.lift ?? 0}px` };
  return (
    <Box sx={box}>
      <Box aria-hidden sx={{ ...centre, fontSize: props.size ?? Math.round(props.h * 0.55) }}>{props.emoji}</Box>
      {props.children}
    </Box>
  );
}

/** A Windows 98 push button, drawn as a span: here it does nothing. */
function FakeButton(props: { text: string }) {
  const sx = { display: 'block', mt: 1, border: BEVEL, bgcolor: '#c0c0c0', color: '#000000', fontWeight: 700, fontSize: 12, textAlign: 'center' };
  return <Box component="span" sx={sx}>{props.text}</Box>;
}

function Spotlight({ ad }: { ad: Extract<PopAd, { look: 'spotlight' }> }) {
  const sticker = { bgcolor: '#ffff00', border: '2px solid #000000', fontSize: 11, fontWeight: 900, px: 0.5, transform: 'rotate(-8deg)' };
  return (
    <>
      <Photo emoji={ad.thumb} h={112}>
        <Box aria-hidden sx={{ ...at({ left: '52%', top: 12 }), width: 46, height: 46, border: '3px solid #ff0000', borderRadius: '50%' }} />
        <Box aria-hidden sx={{ ...at({ left: 34, bottom: 4 }), color: '#ff0000', fontSize: 34, fontWeight: 900, transform: 'rotate(-35deg)' }}>➜</Box>
        <Box sx={{ ...at({ left: 6, top: 8 }), ...sticker }}>{ad.sticker}</Box>
      </Photo>
      <Box sx={{ ...SMALL, display: 'flex', justifyContent: 'space-between', mt: 0.5 }}>
        <span>{ad.source}</span>
        <Box component="span" sx={{ fontWeight: 700, color: '#000000' }}>
          <span>{ad.counter}</span> <span aria-hidden>▶</span>
        </Box>
      </Box>
      <Box sx={{ fontSize: 15, fontWeight: 900, lineHeight: 1.1, mt: 0.5 }}>{ad.headline}</Box>
      <Box sx={{ fontSize: 11, color: '#0000ee', textDecoration: 'underline', mt: 0.5 }}>{ad.tease}</Box>
    </>
  );
}

function Grid({ ad }: { ad: Extract<PopAd, { look: 'grid' }> }) {
  const caption = { ...at({ left: 0, right: 0, bottom: 0 }), bgcolor: 'rgba(0,0,0,0.78)', color: '#ffffff', fontSize: 10, fontWeight: 700, lineHeight: 1.15, p: '2px 3px' };
  return (
    <>
      <Box sx={{ fontWeight: 900, fontSize: 13, color: RED, mb: 0.5 }}>{ad.heading}</Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.5 }}>
        {ad.tiles.map((t) => {
          const loud = t.badge.length > 2; // "#3 WILL SHOCK YOU" shouts in red
          const badge = { ...at({ left: 0, top: 0 }), fontSize: 9, fontWeight: 900, px: 0.5, color: loud ? '#ffffff' : '#000000', bgcolor: loud ? RED : '#ffff00' };
          return (
            <Photo key={t.headline} emoji={t.thumb} h={100} size={34} lift={34}>
              <Box sx={badge}>{t.badge}</Box>
              <Box sx={caption}>{t.headline}</Box>
            </Photo>
          );
        })}
      </Box>
    </>
  );
}

function Video({ ad }: { ad: Extract<PopAd, { look: 'video' }> }) {
  const play = { ...at({ left: '50%', top: '50%' }), transform: 'translate(-50%, -50%)', width: 44, height: 44, borderRadius: '50%', bgcolor: '#ff0000', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, pl: '3px' };
  return (
    <>
      <Photo emoji={ad.thumb} h={112} bg="#202020">
        <Box aria-hidden sx={play}>▶</Box>
        <Box sx={{ ...at({ right: 4, bottom: 7 }), bgcolor: 'rgba(0,0,0,0.85)', color: '#ffffff', fontSize: 10, fontWeight: 700, px: 0.5 }}>{ad.duration}</Box>
        <Box aria-hidden sx={{ ...at({ left: 0, bottom: 0 }), height: 3, width: '30%', bgcolor: '#ff0000' }} />
      </Photo>
      <Box sx={{ fontSize: 13, fontWeight: 900, color: RED, mt: 0.5 }}>{ad.headline}</Box>
      <Box sx={{ fontSize: 11 }}>{ad.caption}</Box>
      <Box sx={{ fontSize: 10, fontWeight: 700, color: NAVY, mt: 0.5 }}>{ad.handle}</Box>
      <Box sx={SMALL}>{ad.views}</Box>
    </>
  );
}

function BeforeAfter({ ad }: { ad: Extract<PopAd, { look: 'beforeAfter' }> }) {
  return (
    <>
      <Box sx={{ fontWeight: 700, fontSize: 12, color: NAVY, mb: 0.5 }}>{ad.handle}</Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', border: SUNKEN }}>
        {[ad.before, ad.after].map((side, i) => (
          <Box key={side.label} sx={{ position: 'relative', height: 92, bgcolor: i ? '#fff4b8' : '#cfcfcf', borderLeft: i ? '2px dashed #808080' : 'none' }}>
            <Box aria-hidden sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', pt: 1.5, fontSize: 42, filter: i ? 'none' : 'grayscale(1)' }}>{side.thumb}</Box>
            <Box sx={{ ...at({ left: 0, right: 0, top: 0 }), textAlign: 'center', fontSize: 10, fontWeight: 900, color: '#ffffff', bgcolor: i ? RED : '#404040' }}>{side.label}</Box>
          </Box>
        ))}
      </Box>
      <Box sx={{ fontSize: 11, fontWeight: 700, mt: 0.5 }}>
        <span aria-hidden>♡ </span>
        <span>{ad.likes}</span>
      </Box>
      <Box sx={{ fontSize: 11 }}>{ad.caption}</Box>
      <Box sx={{ ...SMALL, mt: 0.5 }}>{ad.fine}</Box>
    </>
  );
}

function Shop({ ad }: { ad: Extract<PopAd, { look: 'shop' }> }) {
  const stamp = { ...at({ right: 4, top: 22 }), transform: 'rotate(-14deg)', border: `3px double ${RED}`, color: RED, bgcolor: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: 900, px: 0.5 };
  const flash = { bgcolor: RED, color: '#ffffff', fontSize: 14, fontWeight: 900, letterSpacing: 2, textAlign: 'center', mb: 0.5 };
  const burst = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 46, height: 46, clipPath: BURST, bgcolor: '#ffff00', color: RED, fontSize: 11, fontWeight: 900 };
  const prices = { display: 'flex', alignItems: 'center', gap: 0.75, ...(ad.sale === 'flash' && { bgcolor: '#ffff00', px: 0.5, mt: 0.5 }) };
  return (
    <>
      {ad.sale === 'flash' && <Box sx={flash}>{ad.sticker}</Box>}
      <Box sx={SMALL}>{ad.store}</Box>
      <Photo emoji={ad.thumb} h={72}>{ad.sale === 'stamp' && <Box sx={stamp}>{ad.sticker}</Box>}</Photo>
      <Box sx={{ fontWeight: 700, fontSize: 13, color: NAVY, mt: 0.5 }}>{ad.name}</Box>
      <Box sx={{ fontSize: 11 }}>{ad.pitch}</Box>
      <Box sx={{ fontSize: 11, color: '#c45500' }}>{ad.rating}</Box>
      <Box sx={prices}>
        <Box component="span" sx={{ fontWeight: 900, fontSize: 18, color: RED }}>{formatShekels(ad.nowAgorot)}</Box>
        <Box component="s" sx={SMALL}>{formatShekels(ad.wasAgorot)}</Box>
        {ad.sale === 'stamp' ? <Box component="span" sx={burst}>{discountText(ad)}</Box> : <Box component="span" sx={{ fontWeight: 900, fontSize: 12, color: RED }}>{discountText(ad)}</Box>}
        {ad.sale === 'stamp' && <Box component="span" aria-hidden sx={{ color: '#ff0000', fontSize: 20, fontWeight: 900 }}>⬅</Box>}
      </Box>
      {ad.urgency.map((line) => (
        <Box key={line} sx={{ fontSize: 10, color: RED }}>{line}</Box>
      ))}
      <FakeButton text={ad.cta} />
    </>
  );
}

/** The ad, in the layout its `look` (and a shop's `sale`) picks. */
export function PopUpBody({ ad }: { ad: PopAd }) {
  if (ad.look === 'spotlight') return <Spotlight ad={ad} />;
  if (ad.look === 'grid') return <Grid ad={ad} />;
  if (ad.look === 'video') return <Video ad={ad} />;
  if (ad.look === 'beforeAfter') return <BeforeAfter ad={ad} />;
  return <Shop ad={ad} />;
}

