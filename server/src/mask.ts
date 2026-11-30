// Hides emails and passcodes in plain chat text: in saved chats (D142), and
// in Langfuse traces (D146), which hold JSON. Parse JSON first and mask only
// its text values: in raw JSON, a plain number such as 105000 would become
// `[code]`, and an escape such as `\u001b` before an email would break.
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
