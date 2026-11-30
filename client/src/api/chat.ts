// The chat's API types, and the parts of the chat panel that are not React.
import type { components } from './schema';

export type Chat = components['schemas']['Chat'];
export type ChatAnswer = components['schemas']['ChatAnswer'];
/** What the panel shows of a turn; `createdAt` is not shown. */
export type ShownTurn = Omit<components['schemas']['ChatTurn'], 'createdAt'>;

/** Who asks; each kind of chat is kept for a different time (D142). */
export type Asker = 'account' | 'demo' | 'visitor';

/** The longest message the API takes (D10). */
export const MAX_MESSAGE = 1000;

/** A visitor has their own route, never one with an optional login (D140). */
export function chatPath(asker: Asker): string {
  return asker === 'visitor' ? '/chat/visitor' : '/chat';
}

// Must match D10 in PROGRESS.md; the server's limits.ts sets the real times.
const KEPT: Record<Asker, string> = {
  account: 'for 7 days after your last message',
  demo: 'until your demo ends',
  visitor: 'for 24 hours after your last message',
};

/** What a user must know before typing. Langfuse is named because its copy
 * does not follow the times above. */
export function chatNotice(asker: Asker): string {
  return (
    "Claude, Anthropic's AI, answers here and can be wrong. " +
    "Don't type personal details. " +
    `Your chat is saved ${KEPT[asker]}. ` +
    'A copy may also be kept in Langfuse, our tool for checking answers.'
  );
}

/** The line under an answer that is not a banking answer (D138). */
export const KIND_NOTE = {
  answered: undefined,
  off_topic: 'Not about banking',
  unknown: "Not covered by the bank's rules",
} as const;
