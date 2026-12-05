// A scripted fake model for the assistant's graph (D168: the seam is
// LangChain's chat-model type). It plays AI messages back in order and
// records what each call received. No network, no Claude.
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, type BaseMessage } from '@langchain/core/messages';

/** An AI message that asks for one tool, with no arguments. */
export function toolCall(name: string, id = 'call-1'): AIMessage {
  const call = { name, args: {}, id, type: 'tool_call' as const };
  return new AIMessage({ content: '', tool_calls: [call] });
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
