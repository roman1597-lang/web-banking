// D167's mask for the assistant's traces: the shape stays, its values go.
import { describe, expect, it } from '@jest/globals';
import { maskShape } from '../src/mask';

describe('maskShape', () => {
  it.each([
    ['a number', '{"balanceAgorot":523400}', '{"balanceAgorot":"[amount]"}'],
    ['an amount in text', '{"answer":"You have ₪5,234.00."}', '{"answer":"You have ₪[amount]."}'],
    ['an email, a masked one too', '["dana@example.com","d***@example.com"]', '["[email]","[email]"]'],
    ['JSON inside text (a tool result)', '{"content":"{\\"balanceAgorot\\":523400}"}', '{"content":"{\\"balanceAgorot\\":[amount]}"}'],
    ['JSON as a string (a tool input)', '"{\\"toEmail\\":\\"dov@example.com\\",\\"amountAgorot\\":1050}"', '{"toEmail":"[email]","amountAgorot":"[amount]"}'],
    ['keys, names, true and null stay', '{"name":"get_balance","ok":true,"x":null}', '{"name":"get_balance","ok":true,"x":null}'],
  ])('%s', (_name, data, masked) => {
    expect(maskShape(data)).toBe(masked);
  });

  it.each([
    ['plain text', 'tools'],
    ['a lone number', '523400'],
    ['cut-off JSON', '{"balanceAgorot":52'],
    ['not text', 42],
  ])('%s is hidden whole', (_name, data) => {
    expect(maskShape(data)).toBe('[hidden]');
  });
});
