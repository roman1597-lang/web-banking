// D111 (his picks 2026-11-25, WB-94): the bottom-right pop-up shows an ad
// of today (copy in popups.ts) in one of 3 looks: clickbait box, shop
// listing, sponsored post. Since WB-95 (his change, same day) it wears the
// 2000s: a Windows 98 window like the scam pop-up, the ad's label in the
// title bar, a sunken white page, link-blue headlines and grey push
// buttons. Nothing in it is a button or a link but its [X]; the "buttons"
// are spans. Emoji stand in for product photos, so they are aria-hidden.
// Nothing moves.
import { Box } from '@mui/material';
import { formatShekels } from '../api/money';
import { BEVEL, CloseX } from './AdParts';
import { discountText, type PopAd } from './popups';

const FONT = 'Tahoma, Verdana, "Segoe UI", sans-serif';
const SMALL = { fontSize: 10, color: '#555555' };
const RED = '#cc0c39';
const SUNKEN = '2px inset #808080';

/** An emoji in a sunken grey box: the product "photo". */
function Thumb(props: { emoji: string; w: number | string; h: number }) {
  const sx = { flexShrink: 0, width: props.w, height: props.h, border: SUNKEN, bgcolor: '#e8e8e8' };
  const centre = { display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: Math.round(props.h * 0.55) };
  return <Box aria-hidden sx={{ ...sx, ...centre }}>{props.emoji}</Box>;
}

/** A Windows 98 push button, drawn as a span: here it does nothing. */
function FakeButton(props: { text: string }) {
  const sx = { display: 'block', mt: 1, border: BEVEL, bgcolor: '#c0c0c0', color: '#000000', fontWeight: 700, fontSize: 12, textAlign: 'center' };
  return <Box component="span" sx={sx}>{props.text}</Box>;
}

function Body({ ad }: { ad: PopAd }) {
  if (ad.look === 'clickbait')
    return (
      <>
        <Box sx={{ fontWeight: 700, fontSize: 13, color: '#000080', mb: 0.5 }}>{ad.heading}</Box>
        {ad.stories.map((s) => (
          <Box key={s.headline} sx={{ display: 'flex', gap: 1, py: 0.5, borderTop: '1px dotted #808080' }}>
            <Thumb emoji={s.thumb} w={44} h={44} />
            <Box>
              <Box sx={{ fontSize: 11, color: '#0000ee', textDecoration: 'underline', lineHeight: 1.25 }}>{s.headline}</Box>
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
        <Box sx={{ fontWeight: 700, fontSize: 13, color: '#000080', mt: 0.5 }}>{ad.name}</Box>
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
        <FakeButton text={ad.cta} />
      </>
    );
  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
        <Thumb emoji={ad.thumb} w={28} h={28} />
        <Box sx={{ fontWeight: 700, fontSize: 12, color: '#000080' }}>{ad.handle}</Box>
      </Box>
      <Thumb emoji={ad.thumb} w="100%" h={84} />
      <Box sx={{ fontSize: 11, fontWeight: 700, mt: 0.5 }}>
        <span aria-hidden>♡ </span>
        <span>{ad.likes}</span>
      </Box>
      <Box sx={{ fontSize: 11 }}>{ad.caption}</Box>
      <FakeButton text={ad.cta} />
    </>
  );
}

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
        <Body ad={ad} />
      </Box>
    </Box>
  );
}
