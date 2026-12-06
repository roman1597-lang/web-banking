// A scripted fake model for the assistant's graph (D168: the seam is
// LangChain's chat-model type). It plays AI messages back in order and
// records what each call received. No network, no Claude.
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import {
  AIMessage,
  type BaseMessage,
  type MessageContent,
} from '@langchain/core/messages';

/** An AI message that asks for one tool, with no arguments. `content` =
 * what came with the call, such as a thinking block. */
export function toolCall(
  name: string,
  id = 'call-1',
  content: MessageContent = '',
): AIMessage {
  const call = { name, args: {}, id, type: 'tool_call' as const };
  return new AIMessage({ content, tool_calls: [call] });
}

/** What Claude sends when it refuses: `stop_reason` is `refusal`. */
export function refusal(): AIMessage {
  const response_metadata = { stop_reason: 'refusal' };
  return new AIMessage({ content: '', response_metadata });
}

export class ScriptedModel extends BaseChatModel {
  /** The messages of each call, in order. */
  readonly seen: BaseMessage[][] = [];
  /** What bindTools was given. */
  bound?: { tools: unknown[]; options: unknown };
  private readonly script: AIMessage[];
  constructor(script: AIMessage[]) {
    super({});
    this.script = script;
  }
  // A method, not a field: the base constructor already calls it.
  _llmType(): string {
    return 'scripted';
  }
  override bindTools(tools: unknown[], options?: unknown): this {
    this.bound = { tools, options };
    return this;
  }
  // LangChain calls this once per model call: messages in, a message out.
  async _generate(messages: BaseMessage[]) {
    const message = this.script[this.seen.length];
    this.seen.push(messages);
    if (!message) throw new Error('the script is used up');
    return { generations: [{ text: '', message }] };
  }
}
