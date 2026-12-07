// A fake Claude for the adapter's tests: a `fetch` that plays back scripted
// answers and records each request. Nothing reaches the network.

/** One recorded request: its URL, headers and parsed JSON body. */
export interface ClaudeCall {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

/** A Messages API answer. A thinking block comes first, as Haiku 5.5 sends
 * one by default; `text: null` = no text block at all. */
export function claudeMessage(text: string | null, stopReason = 'end_turn') {
  const thinking = { type: 'thinking', thinking: '', signature: 'fake' };
  return {
    status: 200,
    body: {
      id: 'msg_fake',
      type: 'message',
      role: 'assistant',
      model: 'claude-haiku-5-5',
      content: text === null ? [thinking] : [thinking, { type: 'text', text }],
      stop_reason: stopReason,
      stop_sequence: null,
      usage: { input_tokens: 1230, output_tokens: 40 },
    },
  };
}

/** A Messages API error, such as 400 invalid_request_error. */
export function claudeError(status: number, type: string) {
  const error = { type, message: 'a message that must not be repeated' };
  return { status, body: { type: 'error', error } };
}

/** Plays `script` back in order; the last entry repeats. 'hang' = no answer
 * until the caller gives up; 'down' = the connection fails. */
export function fakeClaude(
  ...script: ({ status: number; body: object; headers?: Record<string, string> } | 'hang' | 'down')[]
) {
  const calls: ClaudeCall[] = [];
  const fn = async (url: string | URL | Request, init?: RequestInit) => {
    const step = script[Math.min(calls.length, script.length - 1)];
    calls.push({
      url: String(url),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)),
    });
    if (step === 'hang') {
      // Settles only when the caller's signal aborts, as a real fetch does.
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    }
    if (step === undefined || step === 'down') throw new TypeError('down');
    return new Response(JSON.stringify(step.body), {
      status: step.status,
      headers: { 'content-type': 'application/json', ...step.headers },
    });
  };
  // `as typeof fetch` = use it where the real fetch's type is expected.
  return { calls, fetch: fn as typeof fetch };
}
