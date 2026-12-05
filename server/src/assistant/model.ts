// Claude for the assistant's graph (phase 9, D168): LangChain's
// ChatAnthropic, which the graph needs for tool calls, on the settings of
// phase 8's client (llm-claude.ts). Left alone it reads ANTHROPIC_API_KEY,
// ANTHROPIC_API_URL and ANTHROPIC_BASE_URL and retries a call 6 times.

import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { ChatAnthropic } from '@langchain/anthropic';
import {
  type ClaudeOptions,
  clientSettings,
  EFFORT,
  MAX_TOKENS,
  MODEL,
  Reply,
} from '../llm-claude';

/** The assistant's model, or undefined when there is no key (D143). */
export function createAssistantModel(
  apiKey: string | undefined,
  options: ClaudeOptions = {},
): ChatAnthropic | undefined {
  if (!apiKey) return undefined;
  return new ChatAnthropic({
    apiKey,
    model: options.model ?? MODEL,
    maxTokens: MAX_TOKENS,
    // LangChain's own retries (it sets the SDK's to 0): one, as in phase 8.
    maxRetries: 1,
    // { kind, answer } is Claude's own JSON output, which works beside
    // tools. Not `withStructuredOutput`: its default forces a tool call.
    outputConfig: { effort: EFFORT, format: zodOutputFormat(Reply) },
    clientOptions: {
      // The fixed address, logging and the SDK's traces off, 12 s a try.
      ...clientSettings(apiKey, options),
      // On the client, since LangChain makes the calls: these beat
      // ANTHROPIC_CUSTOM_HEADERS, which could replace our key (probe).
      defaultHeaders: { Authorization: `Bearer ${apiKey}`, 'X-Api-Key': null },
    },
  });
}
