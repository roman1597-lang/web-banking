// Error text (D105): the client owns it. Field errors are keyed by field,
// banners by `code`; the server's `message` is never shown or matched.
import { describe, expect, it } from 'vitest';
import { bannerText, fieldText } from './errors';

describe('fieldText', () => {
  it('one text per field, whatever the server wrote', () => {
    expect(fieldText('amountAgorot')).toBe('Enter an amount of at least ₪0.01.');
    expect(fieldText('toEmail')).toBe('Enter a valid email address.');
    expect(fieldText('email')).toBe('Enter a valid email address.');
  });

  it('a field the client does not know gets a generic text', () => {
    expect(fieldText('nonsense')).toBe('Check this field.');
  });
});

describe('bannerText', () => {
  it('by code; the texts match docs/design.md section 1', () => {
    expect(bannerText('INVALID_CREDENTIALS')).toBe('The email or password is wrong.');
    expect(bannerText('INVALID_REFRESH')).toBe('Log in again.');
    expect(bannerText('INTERNAL_ERROR')).toBe('Something went wrong on our side.');
  });

  it('an unknown code falls back to the 500 text', () => {
    expect(bannerText('SOMETHING_NEW')).toBe('Something went wrong on our side.');
  });
});
