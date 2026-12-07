// The assistant's own sentences for a settled card (phase 9; D173, D177;
// #298's review, WB-193): the bank's refusal in words, never its raw
// code, and a no that a dead run's earlier yes had already paid.
import { describe, expect, it } from '@jest/globals';
import type { ConfirmCard } from '../src/assistant/transfer';
import { outcomeSentence } from '../src/assistant/words';

const card = { toEmail: 'dov@example.com', amountAgorot: 1050 } as ConfirmCard;
const refused = (code: string) => outcomeSentence(card, { status: 'refused', code }, true);

describe("a settled card's sentence", () => {
  it.each([
    ['INSUFFICIENT_FUNDS', 'The amount is more than your balance.'],
    ['RECEIVER_NOT_FOUND', 'No verified account has that email.'],
    ['SELF_TRANSFER', 'You cannot send money to yourself.'],
    ['DEMO_RECEIVER_ONLY', 'A demo account can send only to a demo account, such as demo-receiver@example.com.'],
    ['IDEMPOTENCY_KEY_REUSED', 'Its key was already used for another transfer.'],
  ])('%s: the bank refused, in words', (code, words) => {
    expect(refused(code)).toBe(`The bank refused ₪10.50 to dov@example.com. ${words} Nothing was sent.`);
  });

  it('an unknown code is never shown', () => {
    expect(refused('SOMETHING_NEW')).toBe('The bank refused ₪10.50 to dov@example.com. Nothing was sent.');
  });

  it('a yes that paid; a no whose earlier yes had paid says why', () => {
    expect(outcomeSentence(card, { status: 'sent' }, true)).toBe('Sent ₪10.50 to dov@example.com.');
    expect(outcomeSentence(card, { status: 'sent' }, false)).toBe(
      'Your earlier yes had already sent ₪10.50 to dov@example.com, so it could not be cancelled.',
    );
  });

  it('a no and a late yes move nothing', () => {
    expect(outcomeSentence(card, { status: 'cancelled' }, false)).toBe('Cancelled ₪10.50 to dov@example.com. Nothing was sent.');
    expect(outcomeSentence(card, { status: 'expired' }, true)).toBe(
      'The confirmation for ₪10.50 to dov@example.com expired. Nothing was sent.',
    );
  });
});
