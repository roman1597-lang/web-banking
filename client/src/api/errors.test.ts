// Error text (D105): the client owns it. Field errors are keyed by field,
// banners by `code`; the server's `message` is never shown or matched.
import { describe, expect, it } from 'vitest';
import { bannerText, fieldErrors, fieldText } from './errors';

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

describe('fieldErrors', () => {
  it('a 400: the client text under each field the server named', () => {
    const details = [
      { field: 'toEmail', message: 'Invalid email address' },
      { field: 'amountAgorot', message: 'Too small: expected number to be >=1' },
    ];
    expect(fieldErrors('VALIDATION_FAILED', details)).toEqual({
      toEmail: 'Enter a valid email address.',
      amountAgorot: 'Enter an amount of at least ₪0.01.',
    });
  });

  it('a 422 that belongs to one field: its text under that field (design.md)', () => {
    expect(fieldErrors('INSUFFICIENT_FUNDS')).toEqual({
      amountAgorot: 'The amount is more than your balance.',
    });
    expect(fieldErrors('RECEIVER_NOT_FOUND')).toEqual({
      toEmail: 'No verified account has that email.',
    });
    expect(fieldErrors('SELF_TRANSFER')).toEqual({
      toEmail: 'You cannot send money to yourself.',
    });
  });

  it('any other code: no field text, since it is a banner', () => {
    expect(fieldErrors('INTERNAL_ERROR')).toEqual({});
  });
});
