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

  it('masked JSON text still parses', () => {
    const json = JSON.stringify([{ content: 'dana@example.com 482913' }]);
    expect(JSON.parse(maskPrivate(json))).toEqual([
      { content: '[email] [code]' },
    ]);
  });

  it('keeps other numbers and text', () => {
    // 5 and 7 digits are not a passcode; @ alone is not an email.
    const text = 'send ₪12345 or 1234567 @ noon';
    expect(maskPrivate(text)).toBe(text);
  });
});
