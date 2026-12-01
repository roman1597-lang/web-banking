// The `llm` port (D146): what the chat needs from a language model. Tests
// pass a fake; the real one is the Claude adapter (llm-claude.ts). The
// vendor's SDK stays behind this file.

/** What kind of answer it is (D138): a banking answer, a question outside
 * banking, or a banking question the rules don't cover. */
export const REPLY_KINDS = ['answered', 'off_topic', 'unknown'] as const;
// `(typeof X)[number]` = one of the array's values, so the type and the
// list cannot drift apart.
export type ReplyKind = (typeof REPLY_KINDS)[number];

/** One turn of the conversation. The server sets the role, never the
 * browser (D142). */
export interface Turn {
  role: 'user' | 'assistant';
  content: string;
}

export interface LlmReply {
  kind: ReplyKind;
  answer: string;
  /** The model refused the question, and `answer` is our own decline. Never
   * send either again: the refusals would go on (D147). Absent otherwise. */
  refused?: true;
  /** Tokens used: the eval sets its limits and the cost from these. Those
   * of a refusal may not be billed. */
  usage: { inputTokens: number; outputTokens: number };
  /** The call's trace (D145), set by traceLlm; absent when tracing is off.
   * Its send can still fail, so Langfuse may not have this trace. */
  traceId?: string;
}

export interface Llm {
  /** Answers the last turn, always a user's. `system` = the rules.
   * `threadId` = the chat, for its trace only (D153): apart from the
   * request, so it never reaches the model. Rejects with LlmCutOffError or
   * LlmUnavailableError, never anything else. */
  answer(
    request: { system: string; turns: Turn[] },
    threadId?: string,
  ): Promise<LlmReply>;
}

/** The answer hit the token cap. Users get the same 503 as below; the eval
 * counts it apart, as a miss. */
export class LlmCutOffError extends Error {
  override name = 'LlmCutOffError';
}

/** Any other failure. The message is safe to log: no key, no chat text. */
export class LlmUnavailableError extends Error {
  override name = 'LlmUnavailableError';
}

/** The model replied, but not as asked: bad JSON, a wrong shape or an
 * unexpected end. To users and in the logs it is the error above, name
 * included; the eval counts it as a miss and reruns only the others. */
export class LlmBadReplyError extends LlmUnavailableError {}

/** Our time budget for one answer ran out. Also the error above to
 * everyone but the eval, which reruns it and counts it apart (D156). */
export class LlmTimeoutError extends LlmUnavailableError {}
