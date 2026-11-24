// Money in the client (D4): integer agorot only. The Amount field's text
// becomes agorot, and agorot become "₪5,230.00", with no float in between.

// Digits, then an optional point and 1 or 2 digits: "10", "10.5", "10.05".
const AMOUNT = /^(\d+)(?:\.(\d{1,2}))?$/;

/** The field's text as agorot, or null when it is not a plain amount. */
export function toAgorot(text: string): number | null {
  const m = AMOUNT.exec(text.trim());
  if (!m) return null;
  // `padEnd` turns "5" into "50" (10.5 = 10 shekels 50 agorot).
  const fraction = (m[2] ?? '').padEnd(2, '0');
  // BigInt keeps every digit, so a long amount is checked, not rounded.
  const agorot = BigInt(m[1] ?? '0') * 100n + BigInt(fraction);
  // The spec's maximum is 2^53 - 1 agorot (D65): the largest exact number.
  return agorot <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(agorot) : null;
}

/** True for a plain amount above the spec's maximum (D65). No balance can
 * be that large, so the page shows the "more than your balance" text. */
export function overMaximum(text: string): boolean {
  // `test` = does the text match? `&&` = and.
  return AMOUNT.test(text.trim()) && toAgorot(text) === null;
}

/** "₪5,230.00"; with `signed`, "+₪250.00" or "-₪10.50" (a transaction). */
export function formatShekels(
  agorot: number,
  options: { signed?: boolean } = {},
): string {
  const sign = agorot < 0 ? '-' : options.signed && agorot > 0 ? '+' : '';
  const abs = BigInt(Math.abs(agorot));
  // Whole shekels with thousands commas; the agorot as two digits.
  const shekels = (abs / 100n).toLocaleString('en-US');
  const rest = String(abs % 100n).padStart(2, '0');
  return `${sign}₪${shekels}.${rest}`;
}
