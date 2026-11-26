// WB-102 (his pick 2026-11-25): the copy of the brand panel beside the Log
// in and Sign up card (BrandPanel.tsx). It sells what this app really does
// - transfers by email, money kept in whole agorot (D4), a two-step sign-up
// with a 6-digit passcode - and nothing it doesn't (brand.test.ts).

/** One feature: a mark for its tile (aria-hidden), a title, one line. */
export type Feature = { mark: string; title: string; body: string };

export const BRAND = {
  headline: 'Money that moves at your speed.',
  // His ask, 2026-11-26: this word of the headline is the secret way into
  // the Y2K theme (SecretWord in ThemeMode.tsx).
  secretWord: 'speed',
  lead: 'Send shekels to anyone with an account, by email. See every agora. Open your account in two steps.',
  features: [
    { mark: '➜', title: 'Send in seconds', body: 'Type an email and an amount. It lands in their balance the moment you press Send.' },
    { mark: '₪', title: 'Every agora counted', body: 'Money is kept in whole agorot, so ₪0.10 plus ₪0.20 is always ₪0.30. Never 0.30000000000000004.' },
    { mark: '✓', title: 'Two-step sign-up', body: 'Your details, then the 6-digit code we email you. That is it.' },
  ] satisfies Feature[],
};
