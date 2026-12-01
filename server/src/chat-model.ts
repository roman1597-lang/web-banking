// The app's chat (D143): Claude, traced, with its rules. It is here, not in
// server.ts, because a test can't import server.ts without starting it.

import type { ChatModel } from './app';
import { chatRules } from './chat-rules';
import { type ClaudeOptions, createClaudeLlm, MODEL } from './llm-claude';
import { traceLlm } from './tracing';

/** The model and its rules, always together; undefined without a key, and
 * chat then answers 503. Traced only if startTracing has run. */
export function createChatModel(
  apiKey: string | undefined,
  options: ClaudeOptions = {},
): ChatModel | undefined {
  const claude = createClaudeLlm(apiKey, options);
  if (!claude) return undefined;
  // The same id that the adapter sends, so the trace's cost is right.
  const model = options.model ?? MODEL;
  return { llm: traceLlm(claude, model), rules: chatRules() };
}
