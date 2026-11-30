// Hides private values in chat text: in saved chats (D142) and in Langfuse
// traces (D146). It works on plain text and on JSON text, where a line
// break is the two characters `\` and `n`, and a quote is `\"`.

// An email. A backslash never joins a match, so a JSON escape stays whole:
// - `(?<!\\)` = not right after a backslash, so the `n` of `\n` stays out;
// - `[^\s"@\\]` = any character but a space, `"`, `@` or a backslash.
// The last part allows `@`, so in `a@b.co,c@d.org` both emails go.
const EMAIL = /(?<!\\)[^\s"@\\]+@[^\s"@\\]+\.[^\s"\\]+/g;

// Exactly 6 digits, as a passcode is. `(?<!\d)` and `(?!\d)` = no digit
// before or after. Not `\b`: in JSON text the `n` of `\n` is a letter
// touching the code, so `\b` would miss it.
const CODE = /(?<!\d)\d{6}(?!\d)/g;

/** `text` with each email as `[email]` and each 6-digit code as `[code]`. */
export function maskPrivate(text: string): string {
  return text.replace(EMAIL, '[email]').replace(CODE, '[code]');
}
