// WB-102 (his picks 2026-11-25): the brand panel beside the Log in and
// Sign up card, in the classic look only (AuthCard.tsx): a gradient
// headline, a lead and 3 features on glass tiles (copy in brand.ts). One
// word of the headline is the secret way into Y2K (2026-11-26). It
// slides in once it scrolls into view (useReveal.ts), each part 90 ms
// after the one above; a tile's mark tilts on hover. All motion sits
// inside MOTION. The headline and lead sit straight on the aurora, so
// they use the inks classic.test.ts checks there.
import { Box, Typography } from '@mui/material';
import { BRAND } from './brand';
import { GLASS, INK, MOTION } from './classic';
import { SecretWord } from './ThemeMode';
import { useReveal } from './useReveal';

const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

export function BrandPanel(props: { sx?: object }) {
  const { ref, seen } = useReveal<HTMLElement>();
  const [before, after] = BRAND.headline.split(BRAND.secretWord);
  // Hidden only while waiting, and only where motion is welcome.
  const slide = (delay: number, more: object = {}) => ({
    [MOTION]: {
      transition: `opacity 0.7s ${EASE} ${delay}ms, transform 0.7s ${EASE} ${delay}ms`,
      ...(seen ? {} : { opacity: 0, transform: 'translateY(24px)' }),
      ...more,
    },
  });
  const headline = {
    fontSize: { xs: 34, md: 48 }, fontWeight: 800, lineHeight: 1.05, letterSpacing: '-0.035em', mb: 2,
    color: 'transparent', backgroundClip: 'text', WebkitBackgroundClip: 'text',
    backgroundImage: `linear-gradient(120deg, ${INK.text} 30%, ${INK.deep})`,
  };
  const mark = {
    flexShrink: 0, width: 40, height: 40, borderRadius: '12px', display: 'grid', placeItems: 'center',
    color: '#ffffff', fontWeight: 700, fontSize: 18, boxShadow: '0 8px 20px -8px rgba(79, 70, 229, 0.6)',
    backgroundImage: `linear-gradient(135deg, ${INK.primary}, ${INK.primaryDark})`,
    [MOTION]: { transition: `transform 0.25s ${EASE}` },
  };
  return (
    <Box component="section" ref={ref} aria-labelledby="brand-headline" data-reveal={seen ? 'in' : 'out'} sx={props.sx}>
      <Typography id="brand-headline" component="h2" sx={{ ...headline, ...slide(0) }}>
        {before}
        <SecretWord word={BRAND.secretWord} />
        {after}
      </Typography>
      <Typography sx={{ fontSize: { xs: 16, md: 18 }, color: INK.text, maxWidth: 460, mb: 4, ...slide(90) }}>
        {BRAND.lead}
      </Typography>
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1.5 }}>
        {BRAND.features.map((f, i) => (
          <Box
            component="li"
            key={f.title}
            sx={{ ...GLASS, display: 'flex', gap: 2, p: 2, borderRadius: '16px', ...slide(180 + i * 90, { '&:hover .mark': { transform: 'rotate(-8deg) scale(1.08)' } }) }}
          >
            <Box className="mark" aria-hidden sx={mark}>
              {f.mark}
            </Box>
            <div>
              <Typography sx={{ fontWeight: 650 }}>{f.title}</Typography>
              <Typography variant="body2" color="text.secondary">
                {f.body}
              </Typography>
            </div>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
