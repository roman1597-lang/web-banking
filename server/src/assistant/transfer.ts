// The assistant's transfer (phase 9; D163, D170, D171). Claude can only
// ask for one: `send_money` is offered to the model but never run as a
// tool. The graph handles the call in two steps. `propose` checks the
// arguments with the transfer route's own rules and saves a card: the
// receiver, the amount, when it expires, and an id. `confirm` pauses the
// run (`interrupt`) with that card; the money moves after the pause, only
// on the user's yes for that id, through the bank's `sendMoney`. The yes
// is read from the answering run's own settings (`userConfig`).

import { randomUUID } from 'node:crypto';
import {
  AIMessage,
  type BaseMessage,
  ToolMessage,
} from '@langchain/core/messages';
import type { ToolCall } from '@langchain/core/messages/tool';
import type { RunnableConfig } from '@langchain/core/runnables';
import { tool } from '@langchain/core/tools';
import { interrupt } from '@langchain/langgraph';
import type { TransferInput } from '../services/transfer';
import { TransferRequest } from '../validation';
import type { Outcome, Paid, Pay, ReceiverCheck } from './bank';
import { boundUser } from './tools';

export const SEND_MONEY = 'send_money';
/** How long a yes still pays a proposed transfer (D170). Not in
 * limits.ts yet: every limit there must be a fact the help bot states
 * (chat-rules.test.ts), and visitors can't use this before its route. */
export const CONFIRM_LIFETIME_MS = 5 * 60_000;

/** What Claude is offered. The fields are the transfer route's
 * (`TransferRequest`), as plain types: a strict tool takes only part of
 * JSON Schema, so `propose` checks the route's rules itself. There is no
 * field for the sender: it is the run's user. */
export const sendMoneyTool = tool(
  () => {
    throw new Error('send_money runs in the graph, after a confirmation');
  },
  {
    name: SEND_MONEY,
    description:
      'Propose a transfer from the logged-in user to another account. ' +
      'The app shows the user a card to confirm; the result says whether ' +
      'the money was sent. Call it alone, never beside another tool.',
    schema: {
      type: 'object',
      properties: {
        toEmail: { type: 'string', description: "The receiver's email." },
        amountAgorot: {
          type: 'integer',
          description: 'The amount in agorot: 1050 is 10.50 shekels.',
        },
      },
      required: ['toEmail', 'amountAgorot'],
      additionalProperties: false,
    },
  },
);

/** What the user confirms. Our code builds it from the tool call's
 * arguments; nothing in it is the model's sentence. */
export interface ConfirmCard extends TransferInput {
  fromEmail: string; // who asked: only this user's yes pays
  /** Names this proposal: a yes must carry it, and the payment's key is
   * made from it. */
  id: string;
  expiresAt: string; // ISO time; a later yes moves nothing (D170)
}

/** The payment's key: the same thread and card give the same key, so a
 * node that runs twice (a resumed run, two yeses at once) replays (D64). */
function paymentKey(threadId: unknown, card: ConfirmCard): string {
  return `assistant:${String(threadId)}:${card.id}`;
}

export interface TransferParts {
  pay: Pay;
  paid: Paid;
  receiver: ReceiverCheck;
  now: () => Date;
}

/** The part of the graph's state these nodes use. */
interface State {
  messages: BaseMessage[];
  confirming: ConfirmCard | null;
}

/** The tool calls of the model's newest reply. */
function asked(messages: BaseMessage[]): ToolCall[] {
  const last = messages.at(-1);
  return AIMessage.isInstance(last) ? (last.tool_calls ?? []) : [];
}

function result(call: ToolCall, outcome: Outcome): ToolMessage {
  const content = JSON.stringify(outcome);
  // The tool's name too, so the route can find a card's result (run.ts).
  const id = call.id ?? '';
  return new ToolMessage({ content, tool_call_id: id, name: call.name });
}

/** Whether a reply with calls to these tools is refused whole: a
 * transfer runs only alone in its reply (D171). The eval reads it too. */
export const isMixed = (names: string[]) => names.includes(SEND_MONEY) && names.length > 1;

/** Where a reply that asks for a transfer goes; undefined when it asks
 * for none. */
export function transferStep(messages: BaseMessage[]) {
  const names = asked(messages).map((call) => call.name);
  if (!names.includes(SEND_MONEY)) return undefined;
  return isMixed(names) ? 'refuse' : 'propose';
}

/** Answers every call of a mixed reply; none of them runs. */
export function refuseMixed(state: State) {
  const refused = { status: 'refused_mixed' } as const;
  return { messages: asked(state.messages).map((c) => result(c, refused)) };
}

/** Saves the card, a step before the pause: `confirm` runs again from
 * its top on resume, so a time read there would be the yes's own. A
 * receiver the bank would refuse gets that refusal here, with no card
 * (D175). */
export function proposeNode(parts: TransferParts) {
  return async (state: State, config: RunnableConfig) => {
    const [call] = asked(state.messages);
    if (!call) throw new Error('assistant: no transfer to propose');
    const input = TransferRequest.safeParse(call.args);
    if (!input.success) {
      const invalid = result(call, { status: 'invalid' });
      return { messages: [invalid], confirming: null };
    }
    const user = boundUser(config);
    const { toEmail } = input.data;
    // `sendMoney`'s order: the user's own address first, then the bank's.
    const code =
      toEmail === user ? 'SELF_TRANSFER' : await parts.receiver(user, toEmail);
    if (code) {
      const refused = result(call, { status: 'refused', code });
      return { messages: [refused], confirming: null };
    }
    const expiresAt = new Date(parts.now().getTime() + CONFIRM_LIFETIME_MS);
    const card = { id: randomUUID(), fromEmail: user };
    const shown = { ...card, ...input.data };
    return { confirming: { ...shown, expiresAt: expiresAt.toISOString() } };
  };
}

/** Pauses with the card, then acts on the user's answer. */
export function confirmNode(parts: TransferParts) {
  return async (state: State, config: RunnableConfig) => {
    const card = state.confirming;
    const [call] = asked(state.messages);
    if (!card || !call) throw new Error('assistant: nothing to confirm');
    // The run stops here and the card goes to the caller. A resumed run
    // starts this node again and passes this line. Nothing above it may
    // have an effect; never wrap it in try/catch, which would swallow the
    // pause. Its return value is not used: LangGraph saves the first
    // answer with a try that failed and returns it again, so after a yes
    // whose payment threw, a later no would pay.
    interrupt(card);
    const outcome = await settle(parts, card, config);
    const settled = { id: card.id, outcome };
    return { messages: [result(call, outcome)], confirming: null, settled };
  };
}

/** The answer holds only an id and yes or no, and is this run's own. What
 * is paid is the saved card: the amount, the receiver and the sender
 * never come from the answer. */
async function settle(
  parts: TransferParts,
  card: ConfirmCard,
  config: RunnableConfig,
): Promise<Outcome> {
  const user = boundUser(config);
  if (user !== card.fromEmail) {
    throw new Error('assistant: another user answered this card');
  }
  const answer: unknown = config.configurable?.transfer_answer;
  const { id, confirm } = Object(answer) as { id?: unknown; confirm?: unknown };
  const key = paymentKey(config.configurable?.thread_id, card);
  const { toEmail, amountAgorot } = card;
  const shown = { toEmail, amountAgorot };
  const refused = confirm !== true || id !== card.id;
  if (refused || parts.now().getTime() > Date.parse(card.expiresAt)) {
    // A yes whose run died after the bank committed: the money moved, so
    // a later no or a late yes must not say otherwise.
    if (await parts.paid(user, key, shown)) return { status: 'sent' };
    return { status: refused ? 'cancelled' : 'expired' };
  }
  return parts.pay(user, shown, key);
}

/** The bank's answer: did `card`'s payment go through (D64)? */
export function cardPaid(paid: Paid, threadId: string, card: ConfirmCard) {
  const { toEmail, amountAgorot } = card;
  return paid(card.fromEmail, paymentKey(threadId, card), { toEmail, amountAgorot });
}

/** Results for the calls the thread's last run left with none, which
 * Claude would refuse: a waiting card's call is "cancelled", or "sent"
 * when its payment went through before its run died; a call of a run
 * that failed (D169) is "failed". */
export async function answerLeft(
  messages: BaseMessage[],
  card: ConfirmCard | null,
  threadId: string,
  paid: Paid,
): Promise<ToolMessage[]> {
  return Promise.all(asked(messages).map(async (call) => {
    if (call.name !== SEND_MONEY || !card) {
      return result(call, { status: 'failed' });
    }
    const sent = await cardPaid(paid, threadId, card);
    return result(call, { status: sent ? 'sent' : 'cancelled' });
  }));
}
