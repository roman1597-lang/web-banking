// D111 (WB-83, his pick 2026-11-24): the scam pop-ups that replaced the
// cookie notice, bottom left (ScamAd.tsx). Satire of the scams banks warn
// about, and each catch names the red flag. His limits: obvious parody,
// no real bank, brand or domain name (scams.test.ts), no field and no
// link, and no ₪ sum with a sign in front (copy.test.ts).

/** `window`: the title bar; `bait`: the button that plays the joke and
 * swaps the pitch (`body`) for the catch (`reveal`). */
export type Scam = { window: string; title: string; body: string; bait: string; reveal: string };

export const SCAMS: Scam[] = [
  {
    window: 'WINNER!!!',
    title: 'You won a FREE computer!',
    body: 'Picked at random from 1 entrant: you. Pay ₪49.90 shipping to claim it.',
    bait: 'Claim my prize',
    reveal: 'No computer ships. A prize you must pay to collect is the scam.',
  },
  {
    window: 'Security Alert',
    title: 'Your account closes in 10 minutes!!',
    body: 'Unusual activity found: you. Verify your account now to keep it open.',
    bait: 'Verify now',
    reveal: 'Your account is fine. A real bank never asks you to verify from a pop-up.',
  },
  {
    window: 'e-Exchange',
    title: 'Miracle exchange rate, today only!',
    body: 'Send ₪100, get ₪10,000 back. Rate approved by our CEO, in a dream.',
    bait: 'Convert everything',
    reveal: 'No rate turns ₪100 into ₪10,000. Your money left; nothing comes back.',
  },
  {
    window: 'URGENT + CONFIDENTIAL',
    title: 'Dear friend, I am a prince',
    body: 'Help me move ₪25,000,000 out of my kingdom and keep 30%. First, a small fee.',
    bait: 'Help the prince',
    reveal: 'The fee is the whole plan. Then another fee. Then no prince.',
  },
];

/** The scam a pop-up shows on its `turn`th appearance, wrapping round. */
export function scamAt(turn: number): Scam {
  return SCAMS[turn % SCAMS.length] ?? SCAMS[0]!;
}
