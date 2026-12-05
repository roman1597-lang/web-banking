// The assistant's graph (phase 9; D81, D168). A graph = nodes (functions
// from the state to a change of it) and edges (what runs next). Ours is
// the tool loop: `agent` calls the model; if its reply asks for tools,
// `tools` runs them and `agent` runs again with the results; a reply with
// no tool call ends the run. The state is the list of messages, and the
// checkpointer saves it after each step under the run's `thread_id`.

import type {
  BaseLanguageModelInput,
} from '@langchain/core/language_models/base';
import { type BaseMessage, SystemMessage } from '@langchain/core/messages';
import type { Runnable } from '@langchain/core/runnables';
import type { StructuredToolInterface } from '@langchain/core/tools';
import {
  type BaseCheckpointSaver,
  END,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { ToolNode, toolsCondition } from '@langchain/langgraph/prebuilt';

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
}

export function buildAssistantGraph(parts: AssistantParts) {
  const { tools } = parts;
  // `strict` = Claude's arguments must match each tool's schema. No
  // `tool_choice`: Claude decides whether to call one (never forced).
  const model = parts.model.bindTools(tools, { strict: true });
  const rules = new SystemMessage(parts.system);
  // MessagesAnnotation = a ready-made state with one field, `messages`;
  // the messages a node returns are appended to it.
  return new StateGraph(MessagesAnnotation)
    .addNode('agent', async (state) => ({
      // The rules go first in each request and are never saved.
      messages: [await model.invoke([rules, ...state.messages])],
    }))
    // D169: a tool that throws fails the run. The default would hand the
    // model the error's text, which can name a host. A tool returns an
    // expected failure ("not enough money") as data; it never throws one.
    .addNode('tools', new ToolNode(tools, { handleToolErrors: false }))
    .addEdge(START, 'agent')
    // To `tools` when the model's last message has tool calls, else END.
    .addConditionalEdges('agent', toolsCondition, ['tools', END])
    .addEdge('tools', 'agent')
    .compile({ checkpointer: parts.checkpointer });
}
