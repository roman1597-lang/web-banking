// The assistant's own sentences (phase 9; D173, D177): the card and the
// outcomes our code knows, in place of Claude's words wherever those
// cannot be trusted or used. Amounts are whole agorot, never a float.

import type { CardOutcome } from '../store/store';
import { CONFIRM_LIFETIME_MS, type ConfirmCard } from './transfer';

/** ₪1,234.50 for 123450 agorot. */
function shekels(agorot: number): string {
  const cents = String(agorot % 100).padStart(2, '0');
  return `₪${Math.floor(agorot / 100).toLocaleString('en-US')}.${cents}`;
}

/** The card's question. */
export function cardSentence({ toEmail, amountAgorot }: ConfirmCard): string {
  const minutes = CONFIRM_LIFETIME_MS / 60_000;
  return `Send ${shekels(amountAgorot)} to ${toEmail}? Confirm or cancel within ${minutes} minutes.`;
}

/** A card a new message settled, told without its amount. */
export const SETTLED_WORDS = {
  sent: 'Your earlier transfer went through.',
  cancelled: 'Your earlier transfer was cancelled. Nothing was sent.',
};

/** What the user's answer did to `card`. */
export function outcomeSentence(card: ConfirmCard, { status, code }: CardOutcome): string {
  const what = `${shekels(card.amountAgorot)} to ${card.toEmail}`;
  if (status === 'sent') return `Sent ${what}.`;
  if (status === 'refused') return `The bank refused ${what}: ${code}. Nothing was sent.`;
  if (status === 'expired') return `The confirmation for ${what} expired. Nothing was sent.`;
  return `Cancelled ${what}. Nothing was sent.`;
}
