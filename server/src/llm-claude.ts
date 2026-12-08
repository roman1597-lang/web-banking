// Claude behind the `llm` port (D139). One call: rules and turns in, one
// JSON answer out. It uses `messages.create`, not `messages.parse`, which
// throws on a refusal that has text, so a refusal would look like a crash.

import Anthropic, { type ClientOptions } from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import {
  LlmBadReplyError,
  LlmCutOffError,
  LlmTimeoutError,
  LlmUnavailableError,
  REPLY_KINDS,
  type Llm,
  type LlmReply,
} from './llm';

// The cheapest model, tried first (D139); the eval decides if it stays.
export const MODEL = 'claude-haiku-5-5';
// Thinking counts toward max_tokens, so a low cap can cut off a short
// answer. Kept at 2,000 (his Q1 a, 2026-12-02): the longest reply in the
// eval was 472 at medium when it was set, 480 in the first held-out score; the room is for thinking spikes, and a full cap
// costs $0.001 on Haiku.
export const MAX_TOKENS = 2_000;
// Medium since 2026-12-02 (WB-138, his Q1 a): at low, about 1 unknown
// reply in 20 still added a related fact. Medium is Haiku 5.5's default.
export const EFFORT = 'medium';
// One time budget (PROGRESS.md's `llm` port task): 12 s a try, up to its
// response headers, and 20 s for everything: both tries, the wait between
// them and reading the answer. Without the second limit, two slow tries
// could take 24 s and more.
export const TRY_MS = 12_000;
const TOTAL_MS = 20_000;

/** The decline a user gets when Claude refuses (stop_reason `refusal`). */
export const DECLINE = 'I can only help with banking here.';

// The shape we ask for. The API promises valid JSON, not every rule: it may
// return `Answered` or a blank text, so Reply.parse checks again below.
export const Reply = z.object({
  kind: z.enum(REPLY_KINDS),
  // `/\S/` = at least one character that is not a space.
  answer: z.string().regex(/\S/),
});

/** For the eval (other models) and the tests (a fake fetch, short waits). */
export interface ClaudeOptions {
  model?: string;
  fetch?: typeof fetch;
  tryMs?: number;
  totalMs?: number;
}

/** What went wrong, in words safe to log: the SDK's own message can repeat
 * what we sent, so only the error's class and HTTP status are used. */
function reason(err: unknown): string {
  if (err instanceof Anthropic.APIError) {
    return `Claude: ${err.constructor.name} ${err.status ?? '(no status)'}`;
  }
  return `Claude: ${err instanceof Error ? err.name : 'unknown error'}`;
}

/** Turns Claude's message into our reply, or throws. */
function read(message: Anthropic.Message): LlmReply {
  const usage = {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  };
  // stop_reason first: a refused or cut-off text can still be valid JSON.
  if (message.stop_reason === 'refusal') {
    return { kind: 'off_topic', answer: DECLINE, refused: true, usage };
  }
  if (message.stop_reason === 'max_tokens') {
    throw new LlmCutOffError('Claude: cut off at max_tokens');
  }
  // By type, never `content[0]`: a thinking block can come first. With no
  // text block, JSON.parse('') throws like any other bad JSON.
  const block = message.content.find((b) => b.type === 'text');
  // Fields the API always sends. Without them the API's response is broken,
  // which says nothing about the model's reply. (The SDK doesn't check.)
  if (
    !message.stop_reason ||
    (block && typeof block.text !== 'string') ||
    !Object.values(usage).every(Number.isInteger)
  ) {
    throw new LlmUnavailableError('Claude: broken response');
  }
  if (message.stop_reason !== 'end_turn') {
    throw new LlmBadReplyError(`Claude: stop_reason ${message.stop_reason}`);
  }
  try {
    return { ...Reply.parse(JSON.parse(block?.text ?? '')), usage };
  } catch (err) {
    // Bad JSON is a SyntaxError and a wrong shape a ZodError. Caught here,
    // so a broken API response can't count as the model's bad reply.
    throw new LlmBadReplyError(reason(err));
  }
}

/** What every client of ours that calls Claude is built with: this
 * adapter's and the assistant's (assistant/model.ts). */
export function clientSettings(
  apiKey: string,
  options: ClaudeOptions = {},
): ClientOptions {
  return {
    // Passing the key stops the SDK's search for another login, but not
    // ANTHROPIC_CUSTOM_HEADERS: each client adds headers that beat those.
    apiKey,
    // The SDK reads more variables by itself. Without these three,
    // ANTHROPIC_BASE_URL could send the key and the chats to another
    // server, ANTHROPIC_LOG=debug could log them, and the SDK's own
    // OpenTelemetry spans could hold their text. Our traces are separate.
    baseURL: 'https://api.anthropic.com',
    logLevel: 'warn',
    openTelemetry: false,
    timeout: options.tryMs ?? TRY_MS,
    fetch: options.fetch, // undefined = the SDK uses the global fetch
  };
}

/** The Claude adapter, or undefined when there is no key: chat is off and
 * its routes answer 503 (D143). */
export function createClaudeLlm(
  apiKey: string | undefined,
  options: ClaudeOptions = {},
): Llm | undefined {
  if (!apiKey) return undefined;
  const client = new Anthropic({
    ...clientSettings(apiKey, options),
    maxRetries: 1,
  });
  return {
    async answer({ system, turns }) {
      // One signal for every try and the waits between them.
      const signal = AbortSignal.timeout(options.totalMs ?? TOTAL_MS);
      try {
        const message = await client.messages.create(
          {
            model: options.model ?? MODEL,
            max_tokens: MAX_TOKENS,
            system,
            messages: turns,
            output_config: { effort: EFFORT, format: zodOutputFormat(Reply) },
          },
          {
            signal,
            // Applied last, so they win. `null` removes a header.
            headers: { Authorization: `Bearer ${apiKey}`, 'X-Api-Key': null },
          },
        );
        return read(message);
      } catch (err) {
        // read()'s own errors are already the right kind.
        if (err instanceof LlmCutOffError) throw err;
        if (err instanceof LlmUnavailableError) throw err;
        // The SDK calls this a "user abort", but only our budget aborts.
        if (signal.aborted) {
          throw new LlmTimeoutError('Claude: time budget used up');
        }
        // Everything else, not only APIError: a broken API response can
        // throw another kind.
        throw new LlmUnavailableError(reason(err));
      }
    },
  };
}
