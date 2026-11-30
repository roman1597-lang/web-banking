// The mask (D142, D146): what it hides in plain text, as saved chats use it.
// Traces are JSON: maskJson parses that first (mask-json.test.ts).

import { describe, expect, it } from '@jest/globals';
import { maskPrivate } from '../src/mask';

describe('maskPrivate', () => {
  it.each([
    ['an email', 'write to dana@example.com now', 'write to [email] now'],
    ['two emails', 'a@b.co,c@d.org', '[email]'],
    ['a code', 'my code is 482913, ok?', 'my code is [code], ok?'],
    ['a code at the start', '482913', '[code]'],
    ['a code after a Hebrew letter', 'קוד482913', 'קוד[code]'],
    ['a code after a letter', 'code482913', 'code[code]'],
    ['a code after a line break', 'my code:\n482913', 'my code:\n[code]'],
    ['an email, then a code', 'dana@example.com 482913', '[email] [code]'],
    ['an email in quotes', 'say "dana@example.com"', 'say "[email]"'],
    ['an email, then a line', 'dana@example.com\n482913 ok', '[email]\n[code] ok'],
    ['a line, then an email', 'hi\ndana@example.com', 'hi\n[email]'],
    // Each backslash here was really typed (WB-143).
    ['a Markdown email', 'dana\\@example.com', '[email]'],
    ['a Markdown name', 'dana\\_levi@example.com', '[email]'],
    ['a Markdown domain', 'dana@example\\.com', '[email]'],
    ['a Windows login', 'CORP\\d@example.com', '[email]'],
  ])('hides %s', (_name, text, masked) => {
    expect(maskPrivate(text)).toBe(masked);
  });

  it('keeps other numbers and text', () => {
    // 5 and 7 digits are not a passcode; @ alone is not an email.
    const text = 'send ₪12345 or 1234567 @ noon';
    expect(maskPrivate(text)).toBe(text);
  });
});
