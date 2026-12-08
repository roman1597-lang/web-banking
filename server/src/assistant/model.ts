// Claude for the assistant's graph (phase 9, D168): LangChain's
// ChatAnthropic, which the graph needs for tool calls, on the settings of
// phase 8's client (llm-claude.ts). Left alone it reads ANTHROPIC_API_KEY,
// ANTHROPIC_API_URL and ANTHROPIC_BASE_URL and retries a call 6 times.

import Anthropic from '@anthropic-ai/sdk';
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

/** LangChain's own retries (it sets the SDK's to 0): one, as in phase 8.
 * The eval's cap counts each of a call's sends. */
export const MODEL_RETRIES = 1;

/** The assistant's model, or undefined when there is no key (D143). No
 * `totalMs`: one budget bounds a whole run's calls (budget.ts). */
export function createAssistantModel(
  apiKey: string | undefined,
  options: Omit<ClaudeOptions, 'totalMs'> = {},
): ChatAnthropic | undefined {
  if (!apiKey) return undefined;
  // The fixed address, logging and the SDK's traces off, 12 s a try.
  const { apiKey: _key, ...settings } = clientSettings(apiKey, options);
  return new ChatAnthropic({
    apiKey,
    model: options.model ?? MODEL,
    maxTokens: MAX_TOKENS,
    maxRetries: MODEL_RETRIES,
    // { kind, answer } is Claude's own JSON output, which works beside
    // tools. Not `withStructuredOutput`: its default forces a tool call.
    outputConfig: { effort: EFFORT, format: zodOutputFormat(Reply) },
    clientOptions: settings,
    // The key is added here, not in `clientOptions`: LangChain hands a
    // model's fields to every tracing callback and hides only `apiKey`
    // (#281's review). These headers beat ANTHROPIC_CUSTOM_HEADERS, which
    // could replace our key (probe); on the client, since LangChain calls.
    createClient: (client) =>
      new Anthropic({
        ...client,
        defaultHeaders: {
          Authorization: `Bearer ${apiKey}`,
          'X-Api-Key': null,
        },
      }),
  });
}
