// The assistant's graph (phase 9; D81, D168). A graph = nodes (functions
// from the state to a change of it) and edges (what runs next). Ours is
// the tool loop: `agent` calls the model; if its reply asks for tools,
// `tools` runs them and `agent` runs again with the results; a reply with
// no tool call ends the run. The state is the list of messages, and the
// checkpointer saves it after each step under the run's `thread_id`.
// A question Claude refuses is taken out of that list again (D147).
// A reply that asks for a transfer takes its own path (transfer.ts):
// `propose` saves a card, `confirm` pauses for the user's yes or no.

import type {
  BaseLanguageModelInput,
} from '@langchain/core/language_models/base';
import { type BaseMessage, SystemMessage } from '@langchain/core/messages';
import type { Runnable } from '@langchain/core/runnables';
import type { StructuredToolInterface } from '@langchain/core/tools';
import {
  Annotation,
  type BaseCheckpointSaver,
  END,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { ToolNode, toolsCondition } from '@langchain/langgraph/prebuilt';
import type { Outcome } from './bank';
import { modelSignal } from './budget';
import { dropTurn, isCut, isRefusal, sent } from './context';
import {
  type ConfirmCard,
  confirmNode,
  proposeNode,
  refuseMixed,
  sendMoneyTool,
  type TransferParts,
  transferStep,
} from './transfer';

// The state = what the checkpointer saves. `messages` is LangGraph's
// ready-made list: the messages a node returns are appended to it, and a
// RemoveMessage deletes one. `refused` and `cut` hold the last value written.
const AssistantState = Annotation.Root({
  ...MessagesAnnotation.spec,
  /** Claude refused this run's question (D147): the caller answers with
   * our own decline, and the question is not in `messages`. */
  refused: Annotation<boolean>,
  /** Claude's reply was cut off (box 93): a 503, and its turn is gone
   * from `messages`, as a refused one's is. */
  cut: Annotation<boolean>,
  /** The transfer that waits for the user's answer, saved before the
   * pause (D170); null when none waits. */
  confirming: Annotation<ConfirmCard | null>,
  /** The user whose thread this is, set by each run's input (thread.ts),
   * which refuses a run for anyone else. */
  owner: Annotation<string | undefined>,
  /** The last card the user answered, and how the bank settled it: the
   * confirmation route's outcome, kept apart from Claude's words (D177). */
  settled: Annotation<{ id: string; outcome: Outcome } | undefined>,
});

/** Everything the graph uses is passed in, so the server, a test and the
 * eval each build it with their own parts. */
export interface AssistantParts {
  /** The seam (D168): ChatAnthropic in the server (model.ts), a scripted
   * fake in tests. This method is all the graph asks of a chat model. */
  model: {
    bindTools(
      tools: StructuredToolInterface[],
      options: { strict: boolean },
    ): Runnable<BaseLanguageModelInput, BaseMessage>;
  };
  checkpointer: BaseCheckpointSaver;
  tools: StructuredToolInterface[];
  /** The rules: the same text on every call, never account data. */
  system: string;
  /** How a confirmed transfer is paid, and the time. Left out, the model
   * is not offered `send_money` (a test of another part). */
  transfer?: TransferParts;
}

const TRANSFERS_OFF: TransferParts = {
  pay: () => Promise.reject(new Error('assistant: transfers are off')),
  paid: async () => false,
  receiver: () => Promise.reject(new Error('assistant: transfers are off')),
  now: () => new Date(0),
};

export function buildAssistantGraph(parts: AssistantParts) {
  const { tools, transfer } = parts;
  // `strict` = Claude's arguments must match each tool's schema. No
  // `tool_choice`: Claude decides whether to call one (never forced).
  const offered = transfer ? [...tools, sendMoneyTool] : tools;
  const model = parts.model.bindTools(offered, { strict: true });
  const rules = new SystemMessage(parts.system);
  return new StateGraph(AssistantState)
    .addNode('agent', async (state, config) => {
      // The run's budget (budget.ts): spent while a tool or the bank
      // worked, no new call starts; spent during one, the call ends.
      const signal = modelSignal(config);
      signal?.throwIfAborted();
      // The rules go first in each request and are never saved. `sent`
      // picks the turns this call gets (context.ts).
      const reply = await model.invoke([rules, ...sent(state.messages)], { signal });
      // Kept, a refused question would make Claude refuse the next ones
      // too, so its whole turn goes, in the same step that saw the refusal.
      if (isRefusal(reply)) {
        return { messages: dropTurn(state.messages), refused: true, cut: false };
      }
      // Cut off, it is a 503 (run.ts): its turn goes too, so Claude never
      // reads a question whose answer the user never saw, and a tool call
      // it was still writing never runs.
      if (isCut(reply)) return { messages: dropTurn(state.messages), refused: false, cut: true };
      return { messages: [reply], refused: false, cut: false };
    })
    // D169: a tool that throws fails the run. The default would hand the
    // model the error's text, which can name a host. A tool returns an
    // expected failure ("not enough money") as data; it never throws one.
    .addNode('tools', new ToolNode(tools, { handleToolErrors: false }))
    .addNode('propose', proposeNode(transfer ?? TRANSFERS_OFF))
    .addNode('confirm', confirmNode(transfer ?? TRANSFERS_OFF))
    .addNode('refuse', refuseMixed)
    .addEdge(START, 'agent')
    // To `tools` when the model's last message has tool calls, else END;
    // a call for a transfer goes to `propose`, or to `refuse` when it is
    // not alone (D171). A refused or cut reply is never added, so the last
    // message is an older turn's, or after a payment this turn's result:
    // neither has a tool call, so END.
    .addConditionalEdges(
      'agent',
      (state) => {
        if (state.refused) return END;
        const step = transfer && transferStep(state.messages);
        return step || toolsCondition(state);
      },
      ['tools', 'propose', 'refuse', END],
    )
    .addEdge('tools', 'agent')
    // Arguments the route's schema refuses get a result at once: no pause.
    .addConditionalEdges(
      'propose',
      (state) => (state.confirming ? 'confirm' : 'agent'),
      ['confirm', 'agent'],
    )
    .addEdge('confirm', 'agent')
    .addEdge('refuse', 'agent')
    .compile({ checkpointer: parts.checkpointer });
}
