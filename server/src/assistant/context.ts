// What a model call gets from the saved thread (phase 9). A model
// remembers nothing between calls: each request holds every message it
// should know. A turn = one question and all that answers it: tool calls,
// their results, the final reply. Only whole turns are sent, so a tool
// call never goes without its result.

import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
  RemoveMessage,
  ToolMessage,
} from '@langchain/core/messages';
import { CHAT_TURNS_SENT } from '../limits';
import { SEND_MONEY } from './transfer';

// Phase 8 counts a question and its answer as two turns; here they are one.
const EARLIER_TURNS = CHAT_TURNS_SENT / 2;

/** Where the turn in progress starts: the last question. 0 if none. */
function turnStart(messages: BaseMessage[]): number {
  const last = messages.findLastIndex((m) => HumanMessage.isInstance(m));
  return Math.max(last, 0);
}

/** The same AI message without its thinking blocks. Claude accepts a
 * thinking block back only while everything before it is unchanged, and
 * an earlier turn's start moves as old turns drop out; removing whole
 * blocks is allowed (Anthropic's docs). */
function withoutThinking(message: BaseMessage): BaseMessage {
  if (!AIMessage.isInstance(message)) return message;
  const { content } = message;
  if (typeof content === 'string') return message;
  const kept = content.filter(
    (block) => block.type !== 'thinking' && block.type !== 'redacted_thinking',
  );
  if (kept.length === content.length) return message;
  // Every other field as it was: the tool calls, and the metadata by
  // which LangChain knows these are Claude's own content blocks.
  return new AIMessage({
    id: message.id,
    content: kept,
    tool_calls: message.tool_calls,
    additional_kwargs: message.additional_kwargs,
    response_metadata: message.response_metadata,
  });
}

/** False for an AI message with no content and no tool call, such as a
 * reply that was only thinking: Claude answers 400 to an empty one. */
function hasContent(message: BaseMessage): boolean {
  if (!AIMessage.isInstance(message)) return true;
  return message.content.length > 0 || (message.tool_calls ?? []).length > 0;
}

/** The messages of one model call: the newest earlier turns, whole and
 * without thinking, then the turn in progress exactly as it is, since
 * Claude needs its own thinking back beside a tool result. */
export function sent(messages: BaseMessage[]): BaseMessage[] {
  const current = turnStart(messages);
  const starts = messages
    .slice(0, current)
    .flatMap((m, index) => (HumanMessage.isInstance(m) ? [index] : []));
  const first = starts.at(-EARLIER_TURNS) ?? starts[0] ?? current;
  return [
    ...messages.slice(first, current).map(withoutThinking).filter(hasContent),
    ...messages.slice(current),
  ];
}

/** A reply Claude did not finish: stopped at `max_tokens`, or for any
 * reason but its end, a tool call or a refusal. A reply with no
 * `stop_reason` key, as a fake model's, is finished. Read, as `isRefusal`
 * reads it, where `invoke` puts it: a streamed reply keeps it elsewhere
 * (`additional_kwargs`), so a stream would need both changed. */
export function isCut(reply: BaseMessage): boolean {
  const { stop_reason: stop } = (reply.response_metadata ?? {}) as { stop_reason?: unknown };
  return stop !== undefined && !['end_turn', 'tool_use', 'refusal'].includes(String(stop));
}

/** Claude refused (D147). ChatAnthropic copies the API's `stop_reason`
 * into `response_metadata`. */
export function isRefusal(reply: BaseMessage): boolean {
  // `as` = the type here; LangChain types this field as unknown keys.
  const metadata = reply.response_metadata as { stop_reason?: unknown };
  return metadata?.stop_reason === 'refusal';
}

/** A transfer's result that says the money moved. */
function paidIn(m: BaseMessage): boolean {
  if (!ToolMessage.isInstance(m) || m.name !== SEND_MONEY) return false;
  try {
    return (JSON.parse(m.text) as { status?: unknown }).status === 'sent';
  } catch {
    return false;
  }
}

/** Removes the turn in progress from the saved thread. LangGraph's
 * message list deletes the message whose id a RemoveMessage names. A turn
 * whose transfer went through stays whole: it is the thread's record of
 * the payment, and without it Claude could propose it again (#297's
 * review). Only the refused reply, never saved, goes then. Any other
 * refused turn goes whole (D147), a refused transfer's too: no money
 * moved there (#297's re-review). */
export function dropTurn(messages: BaseMessage[]): RemoveMessage[] {
  const turn = messages.slice(turnStart(messages));
  if (turn.some(paidIn)) return [];
  return turn.flatMap((m) => (m.id ? [new RemoveMessage({ id: m.id })] : []));
}
