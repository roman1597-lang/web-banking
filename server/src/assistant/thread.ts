// What a run of the assistant starts from (phase 9; D142, D165). The
// graph's memory is its checkpointer, found by `thread_id`. A chat that
// began in phase 8 has saved turns and no checkpoint yet, so its first
// run brings those turns in; every later run adds only the new question.

import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { CHAT_TURNS_SENT } from '../limits';
import type { ChatTurn } from '../store/store';
import type { buildAssistantGraph } from './graph';

/** The input of one run on `threadId`: the question, after the chat's
 * saved turns when the thread has no checkpoint. `turns` = the chat's
 * saved turns, oldest first; they are read only for a new thread. */
export async function runInput(
  graph: ReturnType<typeof buildAssistantGraph>,
  threadId: string,
  turns: ChatTurn[],
  question: string,
) {
  const { values } = await graph.getState({
    configurable: { thread_id: threadId },
  });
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
  return { messages: [...saved, new HumanMessage(question)] };
}
