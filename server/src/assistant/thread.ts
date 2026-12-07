// What a run of the assistant starts from (phase 9; D142, D165). The
// graph's memory is its checkpointer, found by `thread_id`. A chat that
// began in phase 8 has saved turns and no checkpoint yet, so its first
// run brings those turns in; every later run adds only the new question,
// after a result for each tool call the last run left without one.

import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { CHAT_TURNS_SENT } from '../limits';
import type { ChatTurn } from '../store/store';
import type { buildAssistantGraph } from './graph';
import type { Paid } from './bank';
import { answerLeft } from './transfer';

/** The input of one run on `threadId` for `user`: the question, after
 * the chat's saved turns when the thread has no checkpoint. `turns` = the
 * chat's saved turns, oldest first; they are read only for a new thread.
 * `paid` tells whether a waiting card's payment went through. A thread
 * another user ran is refused: that is our bug, and nothing runs. */
export async function runInput(
  graph: ReturnType<typeof buildAssistantGraph>,
  threadId: string,
  turns: ChatTurn[],
  question: string,
  paid: Paid,
  user: string,
) {
  const { values } = await graph.getState({
    configurable: { thread_id: threadId },
  });
  // A thread saved before `owner` existed has none: its card's sender
  // names it, else the asker is trusted. That is safe only because the
  // route takes thread ids from the asker's own saved chat (D142).
  const owner = values.owner ?? values.confirming?.fromEmail ?? user;
  if (owner !== user) throw new Error("assistant: another user's thread");
  // No checkpoint = no values at all. A thread whose every turn was
  // refused is empty too, and then its chat holds no turn to send either.
  const known = (values.messages ?? []).length > 0;
  const saved = known
    ? []
    : turns
        // A refused pair is never sent again (D147). Dropped before the
        // slice, so it takes no place; an even count starts on a question.
        .filter((turn) => !turn.refused)
        .slice(-CHAT_TURNS_SENT)
        .map(({ role, content }) =>
          role === 'user' ? new HumanMessage(content) : new AIMessage(content),
        );
  // A card still waiting, or a run that failed, left calls with no
  // result. The new message drops the card: its yes then moves nothing.
  const card = values.confirming ?? null;
  const left = known
    ? await answerLeft(values.messages, card, threadId, paid)
    : [];
  const messages = [...saved, ...left, new HumanMessage(question)];
  return { messages, confirming: null, owner: user };
}
