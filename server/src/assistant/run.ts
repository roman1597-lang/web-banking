// One message to the assistant (phase 9; D173, D174, D177): POST /chat's
// work once the route knows who asks. The chat's thread is found by its
// owner, or made before the first run, so two first messages meet one
// lock. The run goes through the graph; its end becomes our answer:
// a card our code built, our decline, or Claude's JSON. The question and
// the answer are saved as phase 8 saves them.

import {
  AIMessage,
  type BaseMessage,
  ToolMessage,
} from '@langchain/core/messages';
import type { RunnableConfig } from '@langchain/core/runnables';
import type { Deps } from '../app';
import { ApiError } from '../errors';
import { DECLINE, Reply } from '../llm-claude';
import { type Asker, countMessage, unavailable } from '../services/chat';
import type { SavedKind } from '../store/store';
import type { Paid } from './bank';
import { alone, ThreadBusyError, type ThreadLocks } from './busy';
import type { buildAssistantGraph } from './graph';
import { runInput } from './thread';
import { userConfig } from './tools';
import { CONFIRM_LIFETIME_MS, type ConfirmCard, SEND_MONEY } from './transfer';

export type AssistantGraph = ReturnType<typeof buildAssistantGraph>;
type Run = Awaited<ReturnType<AssistantGraph['invoke']>>;
/** How a run ended, as our answer. */
type Ending = { kind: SavedKind; answer: string; card?: ConfirmCard; refused?: true };

/** What the routes need: a graph per saver, the locks, and the bank's
 * answer to "did this card's payment go through?" (D64). */
export interface Assistant {
  graphs: { account: AssistantGraph; demo: AssistantGraph };
  locks: ThreadLocks;
  paid: Paid;
}

/** At most 9 graph steps a run: 5 model calls with tools between them,
 * or 3 tool rounds and then a card (`propose` and `confirm`, 2 steps).
 * Past it LangGraph throws, and the answer is a 503. */
export const RUN_STEPS = 9;

/** What a new message did to a card that still waited (D177). */
type Settled = { status: 'sent' | 'cancelled' };
/** Our words for it, when Claude's can't tell it. */
const SETTLED_WORDS = {
  sent: 'Your earlier transfer went through.',
  cancelled: 'Your earlier transfer was cancelled. Nothing was sent.',
};

/** The card as the API shows it (`ConfirmCard` in the spec). */
export function shownCard(card: ConfirmCard) {
  const { id, toEmail, amountAgorot, expiresAt } = card;
  return { confirmationId: id, toEmail, amountAgorot, expiresAt };
}

/** Our sentence for a card: amounts in whole agorot, never a float. */
function cardSentence({ toEmail, amountAgorot }: ConfirmCard): string {
  const cents = String(amountAgorot % 100).padStart(2, '0');
  const shekels = Math.floor(amountAgorot / 100).toLocaleString('en-US');
  const minutes = CONFIRM_LIFETIME_MS / 60_000;
  return `Send ₪${shekels}.${cents} to ${toEmail}? Confirm or cancel within ${minutes} minutes.`;
}

/** Any failure of the assistant's parts is a 503 (D169). The log gets
 * the error's name only: its message can hold what was sent. */
function failed(err: unknown): never {
  console.error(`Assistant: the run failed: ${(err as Error)?.name}`);
  throw unavailable();
}

/** Runs the graph, at most `RUN_STEPS` steps; a failure is a 503. */
export function runGraph(
  graph: AssistantGraph,
  input: Parameters<AssistantGraph['invoke']>[0],
  config: RunnableConfig,
): Promise<Run> {
  return graph.invoke(input, { ...config, recursionLimit: RUN_STEPS }).catch(failed);
}

/** The card a run paused with; LangGraph returns it beside the state. */
export function pausedCard(run: Run): ConfirmCard | undefined {
  const { __interrupt__: waits } = run as { __interrupt__?: unknown[] };
  return (waits?.[0] as { value?: ConfirmCard } | undefined)?.value;
}

/** A run's end as our answer. A reply that was cut off, or is not the
 * JSON we asked for, is a 503: counted, nothing saved. */
export function replyOf(run: Run): Ending {
  const card = pausedCard(run);
  if (card) return { kind: 'confirm', answer: cardSentence(card), card };
  // From this run's result, never getState: a failed run leaves the last
  // run's value there (#283's review).
  if (run.refused) return { kind: 'off_topic', answer: DECLINE, refused: true };
  const last: BaseMessage | undefined = run.messages.at(-1);
  const meta = last?.response_metadata as { stop_reason?: unknown };
  const ended = meta?.stop_reason === undefined || meta.stop_reason === 'end_turn';
  let json: unknown = null; // bad JSON stays null, which Reply refuses
  try {
    json = AIMessage.isInstance(last) && ended ? JSON.parse(last.text) : null;
  } catch {}
  const reply = Reply.safeParse(json);
  if (!reply.success) {
    console.error('Assistant: the run ended without a valid reply');
    throw unavailable();
  }
  return reply.data;
}

/** What the new message did to a card still waiting (D177): the result
 * `runInput` gave its call. Undefined when no card waited. */
function settledCard(messages: BaseMessage[]): Settled | undefined {
  const left = messages.find(
    (m) => ToolMessage.isInstance(m) && m.name === SEND_MONEY,
  );
  const { status } = left ? (JSON.parse(left.text) as { status?: unknown }) : {};
  return status === 'sent' || status === 'cancelled' ? { status } : undefined;
}

/** A run's answer. Once a card is settled, a failed or refused run is
 * told in our words: a 503 would hide a payment (D177). `cancelled()`
 * says whether the thread holds the cancel. */
async function endingOf(
  run: () => Promise<Run>,
  settled: Settled | undefined,
  cancelled: () => Promise<boolean>,
): Promise<Ending> {
  if (!settled) return replyOf(await run());
  const ours = { kind: 'answered', answer: SETTLED_WORDS[settled.status] } as const;
  try {
    const ending = replyOf(await run());
    const declined = { ...ours, answer: `${ours.answer} ${DECLINE}`, refused: true } as const;
    return ending.refused ? declined : ending;
  } catch (error) {
    // "Sent" is the bank's word. "Cancelled" is true only once the thread
    // saved it: an unsaved one leaves the card waiting, and a yes pays.
    if (settled.status === 'cancelled' && !(await cancelled())) throw error;
    return ours;
  }
}

/** Runs `work` alone on the thread; another run there is a 409 (D174). */
export async function onThread<T>(
  locks: ThreadLocks,
  threadId: string,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await alone(locks, threadId, work);
  } catch (err) {
    if (!(err instanceof ThreadBusyError)) throw err;
    const busy = 'Your last message is still being answered. Try again in a moment.';
    throw new ApiError(409, 'THREAD_BUSY', busy);
  }
}

/** Answers `message` from `email`, whose asker the route built. */
export async function askAssistant(
  deps: Pick<Deps, 'store'>,
  assistant: Assistant,
  asker: Asker,
  email: string,
  message: string,
) {
  const { owner, now, expiresAt } = asker;
  const chat = await deps.store.getChat(owner, now);
  const threadId =
    chat?.threadId ?? (await deps.store.chatThread(owner, now, expiresAt));
  const graph = asker.demo ? assistant.graphs.demo : assistant.graphs.account;
  return onThread(assistant.locks, threadId, async () => {
    // Read before counting: if the database fails here, nothing counts.
    const turns = chat?.turns ?? [];
    const { paid } = assistant;
    const input = await runInput(graph, threadId, turns, message, paid, email).catch(failed);
    await countMessage(asker.caps, now.getTime());
    const transfer = settledCard(input.messages);
    const config = userConfig(threadId, email);
    const run = () => runGraph(graph, input, config);
    const cancelled = () =>
      graph.getState(config).then(({ values }) => values.confirming === null, () => false);
    const { kind, answer, card, refused } = await endingOf(run, transfer, cancelled);
    // The thread id goes with the turn: had the chat ended during the
    // run, a new one would get another id, away from this checkpoint.
    const exchange = { question: message, answer, kind, refused, transfer, threadId };
    const turn = await deps.store.addToChat(owner, exchange, now, expiresAt);
    return {
      id: turn.id,
      kind,
      answer,
      votable: false, // no trace until the tracing task (D145)
      ...(card ? { confirmation: shownCard(card) } : {}),
      ...(transfer ? { transfer } : {}),
    };
  });
}
