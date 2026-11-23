// D111: how fast the Y2K theme flashes and moves, in seconds per cycle.
// WCAG 2.3.1: nothing may flash more than 3 times a second (a seizure
// risk), so a flash cycle lasts 1/3 s or more; motion.test.ts checks it.

/** On-off blinks: one flash per cycle. */
export const FLASH_SECONDS = { newBadge: 1, prizeBar: 1.2, adButton: 0.8 };

/** Smooth motion, no flashing: one pass or turn per cycle. */
export const MOVE_SECONDS = { ticker: 45, stocks: 35, rainbow: 4, stripes: 2, piggy: 1.6 };

/** Ads: a closed one comes back after `comeback`; a shown banner or
 * skyscraper moves to its next ad every `rotate`. */
export const AD_SECONDS = { comeback: 6, rotate: 12 };
