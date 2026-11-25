// WB-102 (his picks 2026-11-25): the classic look's promises a browser
// won't keep by itself. Every motion stops for users who ask the system
// for less, and the glass never thins the contrast: 4.5:1 for text (WCAG
// 1.4.3) and 3:1 for field borders (WCAG 1.4.11), checked on the darkest
// spot the aurora can make under a card.
import { expect, it } from 'vitest';
import { FIELD, GLASS_ALPHA, INK, LIGHTS, MOTION, PAGE, classicTheme } from './classic';

type Rgb = [number, number, number];
const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const over = (top: Rgb, alpha: number, under: Rgb): Rgb => top.map((c, i) => alpha * c + (1 - alpha) * under[i]!) as Rgb;

/** WCAG relative luminance, then the contrast ratio of two colours. */
function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

// The worst case: all three lights at full strength on one spot, then a card's glass.
const aurora = LIGHTS.reduce((under, l) => over(l.rgb, l.alpha, under), toRgb(PAGE));
const glass = over([255, 255, 255], GLASS_ALPHA, aurora);

it('keeps every text at 4.5:1 or more, on white and on the darkest glass', () => {
  for (const bg of [toRgb('#ffffff'), glass])
    // success: received amounts; error: field messages. MUI's own (#2e7d32, #d32f2f) fall to ~4:1 on the glass.
    for (const ink of Object.values(INK)) expect(contrast(toRgb(ink), bg), ink).toBeGreaterThanOrEqual(4.5);
  // White button text on both ends of the button's gradient.
  for (const stop of [INK.primary, INK.primaryDark]) expect(contrast([255, 255, 255], toRgb(stop))).toBeGreaterThanOrEqual(4.5);
});

it('keeps the brand panel readable straight on the aurora, with no glass under it', () => {
  expect(contrast(toRgb(INK.text), aurora)).toBeGreaterThanOrEqual(4.5); // the lead
  // The headline's gradient ends: large text (48 px), so 3:1 (WCAG 1.4.3).
  for (const end of [INK.text, INK.deep]) expect(contrast(toRgb(end), aurora), end).toBeGreaterThanOrEqual(3);
});

it('draws field borders at 3:1 or more, which the MUI default (1.7:1) does not', () => {
  const field = over([255, 255, 255], FIELD.alpha, glass);
  expect(contrast(toRgb(FIELD.border), field)).toBeGreaterThanOrEqual(3);
});

it('moves nothing for users who ask for less motion', () => {
  const moving: string[] = [];
  function walk(node: unknown, path: string[], allowed: boolean) {
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      const here = [...path, key];
      if (['animation', 'transition', 'transform'].includes(key) && !allowed) moving.push(here.join(' > '));
      walk(value, here, allowed || key === MOTION);
    }
  }
  walk(classicTheme.components, [], false);
  expect(moving).toEqual([]);
});
