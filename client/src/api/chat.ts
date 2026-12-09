// The chat's API types, and the parts of the chat panel that are not React.
import { knownText } from './errors';
import type { components } from './schema';

export type Chat = components['schemas']['Chat'];
export type ChatAnswer = components['schemas']['ChatAnswer'];
export type ConfirmationAnswer = components['schemas']['ConfirmationAnswer'];
/** A transfer card the assistant proposed (D173), as the API shows it. */
export type ShownCard = components['schemas']['ConfirmCard'];
type Outcome = components['schemas']['TransferOutcome'];

/** The line under an answer that settled a transfer card (D173). */
export function transferNote({ status, code }: Outcome, afterNo = false): string {
  // A no that reads sent: a dead run's earlier yes had paid (#298's review).
  if (status === 'sent' && afterNo) return 'Transfer sent: your earlier yes had already paid, so it could not be cancelled';
  if (status === 'sent') return 'Transfer sent';
  // The bank's code in words, as its banner says it (#298's review).
  // A code this page has no words for is left out, never told as our fault.
  const why = code ? knownText(code) : undefined;
  if (status === 'refused') return `Transfer refused by the bank. ${why ? `${why} ` : ''}Nothing was sent.`;
  if (status === 'expired') return 'Transfer expired: nothing was sent';
  return 'Transfer cancelled: nothing was sent';
}
/** The questions a card's answer saves, as the server saves them (D177). */
export const CARD_ANSWERS = { yes: 'Yes, send it.', no: 'No, cancel it.' } as const;
/** What the panel shows of a turn; `createdAt` is not shown. */
export type ShownTurn = Omit<components['schemas']['ChatTurn'], 'createdAt'>;

/** A vote on an answer (D145). */
export type VoteValue = 'up' | 'down';

/** Who asks; each kind of chat is kept for a different time (D142). */
export type Asker = 'account' | 'demo' | 'visitor';

/** The longest message the API takes (D10). */
export const MAX_MESSAGE = 1000;

/** A message's length as the server counts it: trimmed, in characters.
 * `[...text]` splits by character, so an emoji counts 1 (`.length`: 2). */
export function messageLength(text: string): number {
  return [...text.trim()].length;
}

/** A visitor has their own route, never one with an optional login (D140). */
export function chatPath(asker: Asker): string {
  return asker === 'visitor' ? '/chat/visitor' : '/chat';
}

// Must match D10 in PROGRESS.md; the server's limits.ts sets the real times.
const KEPT: Record<Asker, string> = {
  account: 'for 7 days after your last message',
  // A demo's typed copy, the assistant's checkpoint, outlives the demo by
  // up to a day (D189; the phase-end audit, 2026-12-09).
  demo: 'until your demo ends; the assistant keeps each message it answers, as typed, for 24 hours after your last message',
  visitor: 'for 24 hours after your last message',
};

/** What a user must know before typing. Langfuse is named because its copy
 * does not follow the times above. */
export function chatNotice(asker: Asker): string {
  return (
    "Claude, Anthropic's AI, answers here and can be wrong. " +
    "Don't type personal details. " +
    `Your chat is saved ${KEPT[asker]}. ` +
    'A copy may also be kept in Langfuse, our tool for checking answers.' +
    // A visitor's chat belongs to the browser's cookie, not to a person.
    (asker === 'visitor' ? ' Anyone who uses this browser can see it.' : '')
  );
}

/** The line under an answer that is not a banking answer (D138). */
export const KIND_NOTE = {
  answered: undefined,
  off_topic: 'Not about banking',
  unknown: "Not covered by the bank's rules",
  // A proposed transfer (D173): its card is the note; the page shows it.
  confirm: undefined,
} as const;
