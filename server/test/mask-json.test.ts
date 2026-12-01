// The mask for traces (D146). Langfuse hands it JSON text. It parses that
// first and masks only the text values. Masked as raw JSON, the plain number
// and the email in quotes would break it, and the code after an escape would
// slip through (the escape before an email did break it, until #208).
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { maskJson } from '../src/mask';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('maskJson', () => {
  it.each([
    ['keeps a plain number', { n: 105000 }, { n: 105000 }],
    // In JSON text these two characters are \u001b and \u0001.
    ['an escape, then an email', ['\u001bdana@example.com'], ['[email]']],
    ['an escape, then a code', ['\u0001482913'], ['\u0001[code]']],
    // Parsed text has no escapes left: each backslash was really typed.
    ['a Markdown email', ['dana\\@example.com'], ['[email]']],
    ['a Markdown name', ['dana\\_levi@example.com'], ['[email]']],
    ['a Windows login', ['CORP\\d@example.com'], ['[email]']],
    // Masked as raw JSON, this would lose a backslash and no longer parse.
    ['an email in quotes', ['say "dana@example.com"'], ['say "[email]"']],
    ['nested text', { a: [{ b: 'is 482913' }] }, { a: [{ b: 'is [code]' }] }],
  ])('%s', (_name, value, masked) => {
    expect(JSON.parse(maskJson(JSON.stringify(value)))).toEqual(masked);
  });

  it.each([
    ['plain text', 'I am dana@example.com'],
    ['cut-off JSON', '[{"content":"dana@example.com'],
    // Langfuse sends a string as it is, so a lone code parses as a number.
    ['a lone code', '482913'],
    ['a JSON string', '"dana@example.com"'],
    ['null', 'null'],
    ['a value that is not text', { content: 'dana@example.com' }],
  ])('hides all of %s, and neither throws nor logs', (_name, data) => {
    const logs = (['log', 'warn', 'error'] as const).map((method) =>
      jest.spyOn(console, method).mockImplementation(() => {}),
    );
    expect(maskJson(data)).toBe('[hidden]');
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });
});
