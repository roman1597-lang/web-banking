// D111 (his picks 2026-11-25, WB-94): the bottom-right pop-up dressed as
// an ad of today, in one of 3 looks (copy in popups.ts): white, flat and
// rounded, a phone-era card inside the 1999 page. Nothing in it is a
// button or a link but its [X]; the "buttons" are spans. Emoji stand in
// for product photos, so they are aria-hidden. Nothing moves.
import { Box } from '@mui/material';
import { formatShekels } from '../api/money';
import { CloseX } from './AdParts';
import { discountText, type PopAd } from './popups';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const SMALL = { fontSize: 10, color: '#6b6b6b' };
const RED = '#cc0c39';

/** An emoji on a tinted tile: the product "photo". */
function Thumb(props: { emoji: string; w: number | string; h: number }) {
  const sx = { flexShrink: 0, width: props.w, height: props.h, borderRadius: 1, bgcolor: '#f1ece4' };
  const centre = { display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: Math.round(props.h * 0.55) };
  return <Box aria-hidden sx={{ ...sx, ...centre }}>{props.emoji}</Box>;
}

/** A real ad's button, drawn as a span: here it does nothing. Text and
 * fill keep a 4.5:1 contrast (WCAG AA for small text). */
function FakeButton(props: { text: string; bg: string; ink: string }) {
  const sx = { display: 'block', mt: 1, py: 0.5, borderRadius: 1, bgcolor: props.bg, color: props.ink, fontWeight: 700, fontSize: 12, textAlign: 'center' };
  return <Box component="span" sx={sx}>{props.text}</Box>;
}

function Body({ ad }: { ad: PopAd }) {
  if (ad.look === 'clickbait')
    return (
      <>
        <Box sx={{ fontWeight: 700, fontSize: 13, mb: 0.5 }}>{ad.heading}</Box>
        {ad.stories.map((s) => (
          <Box key={s.headline} sx={{ display: 'flex', gap: 1, py: 0.5, borderTop: '1px solid #eeeeee' }}>
            <Thumb emoji={s.thumb} w={44} h={44} />
            <Box>
              <Box sx={{ fontSize: 11, fontWeight: 700, lineHeight: 1.25 }}>{s.headline}</Box>
              <Box sx={SMALL}>{s.source}</Box>
            </Box>
          </Box>
        ))}
      </>
    );
  if (ad.look === 'shop')
    return (
      <>
        <Box sx={SMALL}>{ad.store}</Box>
        <Thumb emoji={ad.thumb} w="100%" h={64} />
        <Box sx={{ fontWeight: 700, fontSize: 13, mt: 0.5 }}>{ad.name}</Box>
        <Box sx={{ fontSize: 11 }}>{ad.pitch}</Box>
        <Box sx={{ fontSize: 11, color: '#c45500' }}>{ad.rating}</Box>
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75 }}>
          <Box component="span" sx={{ fontWeight: 700, fontSize: 16, color: RED }}>{formatShekels(ad.nowAgorot)}</Box>
          <Box component="s" sx={SMALL}>{formatShekels(ad.wasAgorot)}</Box>
          <Box component="span" sx={{ fontSize: 10, fontWeight: 700, color: '#ffffff', bgcolor: RED, px: 0.5 }}>{discountText(ad)}</Box>
        </Box>
        {ad.urgency.map((line) => (
          <Box key={line} sx={{ fontSize: 10, color: RED }}>{line}</Box>
        ))}
        <FakeButton text={ad.cta} bg="#e47911" ink="#1a1a1a" />
      </>
    );
  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5, pr: 3 }}>
        <Thumb emoji={ad.thumb} w={28} h={28} />
        <Box>
          <Box sx={{ fontWeight: 700, fontSize: 12 }}>{ad.handle}</Box>
          <Box sx={SMALL}>{ad.label}</Box>
        </Box>
      </Box>
      <Thumb emoji={ad.thumb} w="100%" h={84} />
      <Box sx={{ fontSize: 11, fontWeight: 700, mt: 0.5 }}>
        <span aria-hidden>♡ </span>
        <span>{ad.likes}</span>
      </Box>
      <Box sx={{ fontSize: 11 }}>{ad.caption}</Box>
      <FakeButton text={ad.cta} bg="#1d4ed8" ink="#ffffff" />
    </>
  );
}

/** The card: its label (a post shows it under the handle), a flat ✕, the
 * pop-up's note on closed ads, then the ad in its look. */
export function PopUpAd(props: { ad: PopAd; note: string; onClose: () => void }) {
  const { ad } = props;
  const frame = { position: 'relative', p: 1.25, bgcolor: '#ffffff', color: '#1a1a1a', fontFamily: FONT, borderRadius: 2, boxShadow: '0 4px 16px rgba(0,0,0,0.35)' };
  return (
    <Box sx={frame}>
      <Box sx={{ position: 'absolute', top: 4, right: 4 }}>
        <CloseX label="Close pop-up ad" onClose={props.onClose} flat />
      </Box>
      {ad.look !== 'post' && (
        <Box component="span" sx={{ ...SMALL, border: '1px solid #c4c4c4', borderRadius: 0.5, px: 0.5 }}>{ad.label}</Box>
      )}
      {props.note && <Box sx={{ fontSize: 10, color: RED, my: 0.5, pr: 3 }}>{props.note}</Box>}
      <Box sx={{ mt: 0.5 }}>
        <Body ad={ad} />
      </Box>
    </Box>
  );
}
