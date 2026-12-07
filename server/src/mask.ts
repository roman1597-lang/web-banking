// Hides emails and passcodes in plain text: in saved chats (D142), and in
// Langfuse traces (D146). Traces are JSON, so maskJson parses them and masks
// only their text values: in raw JSON, a plain number such as 105000 would
// become `[code]`, and the `\"` after an email in quotes would lose its
// backslash, which breaks the JSON. Never give maskPrivate raw JSON.
//
// Known limits: it hides every run of exactly 6 digits, so `₪100000` too;
// it misses a code typed with a space (`482 913`), since hiding that would
// also hide amounts such as `100 000`; it misses an email whose name is in
// quotes (`"dana"@example.com`); and a code at the start of about 250
// characters with no space, then an email, can keep a few of its digits.

// An email. `[^\s"@]` = any character but a space, `"` or `@`, so a typed
// backslash is hidden too, as in `dana\@example.com` (Markdown).
// `{1,254}` (an email's longest) keeps long text with no spaces fast.
// The last part allows `@`, so in `a@b.co,c@d.org` both emails go.
const EMAIL = /[^\s"@]{1,254}@[^\s"@]{1,254}\.[^\s"]+/g;

// Exactly 6 digits, as a passcode is. `(?<!\d)` and `(?!\d)` = no digit
// before or after. Not `\b`: it would miss a code that touches a letter,
// as in `code482913`.
const CODE = /(?<!\d)\d{6}(?!\d)/g;

/** `text` with each email as `[email]` and each 6-digit code as `[code]`. */
export function maskPrivate(text: string): string {
  return text.replace(EMAIL, '[email]').replace(CODE, '[code]');
}

/** What replaces a value maskJson cannot read. */
const HIDDEN = '[hidden]';

/** Langfuse's mask: JSON text with only its text values masked, so numbers
 * and escapes stay whole. Anything but an object or array is hidden whole:
 * plain text, cut-off JSON, or a lone code, which parses as a number. */
export function maskJson(data: unknown): string {
  if (typeof data !== 'string') return HIDDEN;
  try {
    // JSON.parse calls this for each value, the innermost first.
    const parsed: unknown = JSON.parse(data, (_key, value: unknown) =>
      typeof value === 'string' ? maskPrivate(value) : value,
    );
    // `typeof null` is 'object' too, hence the second check.
    return typeof parsed === 'object' && parsed !== null
      ? JSON.stringify(parsed)
      : HIDDEN;
  } catch {
    // Caught here: Langfuse would log the error, and Node's message quotes
    // the text it could not parse.
    return HIDDEN;
  }
}

/** What replaces a number in the assistant's traces (D167). */
const AMOUNT = '[amount]';

// A number as text: digits, with `,` or `.` between groups (`5,234.00`).
const NUMBER = /\d+(?:[.,]\d+)*/g;

/** D167's mask, for the assistant's traces: the shape stays, its values
 * go. Every number, alone or inside text, becomes `[amount]`, and every
 * email `[email]`; keys, tool names, true, false and null stay. A tool's
 * input comes as JSON inside a JSON string, so that string is opened.
 * Anything else that is not an object or array is hidden whole. */
export function maskShape(data: unknown): string {
  if (typeof data !== 'string') return HIDDEN;
  try {
    const parsed: unknown = JSON.parse(data);
    if (typeof parsed === 'string') return maskShape(parsed);
    if (typeof parsed !== 'object' || parsed === null) return HIDDEN;
    // JSON.stringify calls this for each value, keys never.
    return JSON.stringify(parsed, (_key, value: unknown) => {
      if (typeof value === 'number') return AMOUNT;
      if (typeof value !== 'string') return value;
      return value.replace(EMAIL, '[email]').replace(NUMBER, AMOUNT);
    });
  } catch {
    return HIDDEN;
  }
}
