// The user's answer to a transfer card (phase 9; D173, D170, D64): the
// work of POST /chat/confirmations once the route knows who asks. Only
// the card's id and yes or no come from the browser; what is paid is the
// saved card. The outcome is read from the confirm step's own result
// (`settled`), never from Claude's words, so a refusal or a failed model
// call after the bank acted cannot hide a payment (D177).

import { Command } from '@langchain/langgraph';
import type { Deps } from '../app';
import { ApiError } from '../errors';
import { type Asker, countMessage, unavailable } from '../services/chat';
import { CARD_STATUSES, type CardOutcome } from '../store/store';
import type { Outcome } from './bank';
import { type Assistant, endingOf, onThread, shownCard } from './run';
import { failed, runGraph } from './run-graph';
import { runTrace } from './trace';
import { saveTurn } from './save';
import { userConfig } from './tools';
import { cardPaid, type ConfirmCard } from './transfer';
import { CARD_QUESTIONS, outcomeSentence } from './words';

/** The confirm step's saved result (graph.ts). */
type Settled = { id: string; outcome: Outcome };

const gone = () =>
  new ApiError(404, 'CONFIRMATION_NOT_FOUND', 'This transfer is no longer waiting for an answer.');

/** The bank's result as the API shows it; any other is our bug. */
function cardOutcome(outcome: Outcome): CardOutcome {
  const status = CARD_STATUSES.find((name) => name === outcome.status);
  if (!status) throw new Error(`assistant: a card settled as ${outcome.status}`);
  return 'code' in outcome ? { status, code: outcome.code } : { status };
}

/** The card's outcome: from the run, else from the thread a failed run
 * left, by the card's own id, so an older card's outcome never counts.
 * Not settled there: a 503, and the card still waits (a yes replays,
 * D64). Only a thread that can't be read asks the bank, so a payment is
 * still told (#297's review). */
async function outcomeOf(
  run: { settled?: Settled } | undefined,
  card: ConfirmCard,
  thread: () => Promise<{ values: { settled?: Settled } }>,
  { paid }: Assistant,
  threadId: string,
): Promise<CardOutcome> {
  const state = run ?? (await thread().catch(() => undefined))?.values;
  if (state?.settled?.id === card.id) return cardOutcome(state.settled.outcome);
  if (!state && (await cardPaid(paid, threadId, card).catch(() => false))) return { status: 'sent' };
  throw unavailable();
}

/** Answers the card `confirmationId` names with `confirm`, for `email`
 * (the asker the route built). */
export async function answerCard(
  deps: Pick<Deps, 'store'>,
  assistant: Assistant,
  asker: Asker,
  email: string,
  { confirmationId, confirm }: { confirmationId: string; confirm: boolean },
) {
  const { owner, now, expiresAt } = asker;
  const chat = await deps.store.getChat(owner, now);
  if (!chat) throw gone();
  const { threadId } = chat;
  const graph = asker.demo ? assistant.graphs.demo : assistant.graphs.account;
  // The answer rides in the run's settings; `confirm` reads it there
  // (transfer.ts), never from the resume value.
  const config = userConfig(threadId, email, { id: confirmationId, confirm });
  const tidy = () => assistant.keepLatest(threadId, Boolean(asker.demo));
  return onThread(assistant.locks, threadId, async () => {
    const { values, tasks } = await graph.getState(config).catch(failed);
    const card = values.confirming;
    // Waiting = the thread stopped at `confirm` with this very card: paused
    // there, or after a try that failed (D169), which LangGraph leaves out
    // of `next` (its error counts as a write) but keeps in `tasks`.
    const stopped = tasks.some((task) => task.name === 'confirm');
    if (card?.id !== confirmationId || !stopped) throw gone();
    await countMessage(asker.caps, now.getTime());
    // The cast: `invoke` types a Command by the graph's state and nodes.
    const resume = new Command({ resume: confirm }) as Command<unknown, never, never>;
    const trace = runTrace(); // the resume's own trace, in the thread's session
    const run = await runGraph(graph, resume, config, assistant.runMs, trace).catch(() => undefined);
    const transfer = await outcomeOf(run, card, () => graph.getState(config), assistant, threadId);
    const ran = async () => {
      if (!run) throw unavailable(); // Claude failed after the card settled
      return run;
    };
    const ending = await endingOf(ran, outcomeSentence(card, transfer, confirm));
    const { kind, answer, card: another, refused, fallback } = ending;
    const question = confirm ? CARD_QUESTIONS.yes : CARD_QUESTIONS.no;
    const traceId = fallback ? undefined : trace.id();
    const exchange = { question, answer, kind, refused, transfer, threadId, traceId };
    const turn = await saveTurn(deps, owner, exchange, now, expiresAt);
    const shown = another ? { confirmation: shownCard(another) } : {};
    return { id: turn.id, kind, answer, votable: Boolean(traceId) && !turn.unsaved, transfer, ...shown };
  }, tidy);
}
