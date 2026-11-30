// The mask (D142, D146): what it hides in saved chats and in traces. A trace
// is JSON text, where a line break is the two characters \ and n.

import { describe, expect, it } from '@jest/globals';
import { maskPrivate } from '../src/mask';

describe('maskPrivate', () => {
  it.each([
    ['an email', 'write to dana@example.com now', 'write to [email] now'],
    ['two emails', 'a@b.co,c@d.org', '[email]'],
    ['a code', 'my code is 482913, ok?', 'my code is [code], ok?'],
    ['a code at the start', '482913', '[code]'],
    ['a code after a Hebrew letter', 'קוד482913', 'קוד[code]'],
  ])('hides %s', (_name, text, masked) => {
    expect(maskPrivate(text)).toBe(masked);
  });

  it('hides a code after a line break in JSON text', () => {
    // No email before it: the email pattern could swallow the line break
    // and the code, and the test would pass with a broken code pattern.
    const json = JSON.stringify({ content: 'my code:\n482913' });
    expect(json).toContain('\\n482913');
    expect(maskPrivate(json)).toBe('{"content":"my code:\\n[code]"}');
  });

  it.each([
    ['a space between', 'dana@example.com 482913', '[email] [code]'],
    // In JSON text the quote is \" and the line break \n: eating either
    // backslash would break the JSON or swallow the next word.
    ['an email in quotes', 'say "dana@example.com"', 'say "[email]"'],
    ['an email, then a line', 'dana@example.com\n482913 ok', '[email]\n[code] ok'],
    ['a line, then an email', 'hi\ndana@example.com', 'hi\n[email]'],
  ])('masked JSON text still parses: %s', (_name, content, masked) => {
    const json = JSON.stringify([{ content }]);
    expect(JSON.parse(maskPrivate(json))).toEqual([{ content: masked }]);
  });

  it('keeps other numbers and text', () => {
    // 5 and 7 digits are not a passcode; @ alone is not an email.
    const text = 'send ₪12345 or 1234567 @ noon';
    expect(maskPrivate(text)).toBe(text);
  });
});
