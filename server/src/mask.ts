// Hides emails and passcodes in plain chat text: in saved chats (D142), and
// in Langfuse traces (D146), which hold JSON. maskJson parses that and masks
// only its text values: in raw JSON, a plain number such as 105000 would
// become `[code]`, and an escape such as `\u001b` before an email would
// break.
//
// Known limits: it hides every run of exactly 6 digits, so `₪100000` too;
// it misses a code typed with a space (`482 913`), since hiding that would
// also hide amounts such as `100 000`.

// An email. A backslash never joins a match, so the simple JSON escapes
// `\n` and `\"` stay whole even when JSON text does come in:
// - `(?<!\\)` = not right after a backslash, so the `n` of `\n` stays out;
// - `[^\s"@\\]` = any character but a space, `"`, `@` or a backslash.
// `{1,254}` (an email's longest) keeps long text with no spaces fast.
// The last part allows `@`, so in `a@b.co,c@d.org` both emails go.
const EMAIL = /(?<!\\)[^\s"@\\]{1,254}@[^\s"@\\]{1,254}\.[^\s"\\]+/g;

// Exactly 6 digits, as a passcode is. `(?<!\d)` and `(?!\d)` = no digit
// before or after. Not `\b`: in JSON text the `n` of `\n` is a letter
// touching the code, so `\b` would miss it.
const CODE = /(?<!\d)\d{6}(?!\d)/g;

/** `text` with each email as `[email]` and each 6-digit code as `[code]`. */
export function maskPrivate(text: string): string {
  return text.replace(EMAIL, '[email]').replace(CODE, '[code]');
}

// An email in text that is not JSON, where a backslash was really typed, as
// in `dana\@example.com` (Markdown). EMAIL, above, stops at a backslash.
// Known limit: a name in quotes (`"dana"@example.com`) is missed.
const TYPED_EMAIL = /[^\s"@]{1,254}@[^\s"@]{1,254}\.[^\s"]+/g;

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
      typeof value === 'string'
        ? maskPrivate(value.replace(TYPED_EMAIL, '[email]'))
        : value,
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
