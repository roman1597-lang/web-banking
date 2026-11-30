// What the server's environment must not change about a call to Claude, and
// what the adapter may log (review of the adapter). The SDK reads these
// variables by itself; llm-claude.ts overrides each one.
import { afterEach, describe, expect, it, jest } from '@jest/globals';
// OpenTelemetry's API: the SDK makes its own spans through it.
import { INVALID_SPAN_CONTEXT, trace } from '@opentelemetry/api';
import { createClaudeLlm } from '../src/llm-claude';
import { claudeMessage, fakeClaude } from './claude-helpers';

const KEY = ['sk', 'ant', 'test-only'].join('-');
const request = {
  system: 'Rules: banking help only.',
  turns: [{ role: 'user' as const, content: 'Can I send ₪5?' }],
};
const good = claudeMessage('{"kind":"answered","answer":"Yes."}');

/** One call to an adapter whose fetch plays `script` back. */
function ask(script: Parameters<typeof fakeClaude>, totalMs?: number) {
  const fake = fakeClaude(...script);
  // A key with no value is left out, so the real limits apply.
  const options = totalMs === undefined ? {} : { totalMs };
  const llm = createClaudeLlm(KEY, { ...options, fetch: fake.fetch });
  // `llm!` = it exists: KEY is set.
  return { calls: fake.calls, reply: llm!.answer(request) };
}

afterEach(() => {
  delete process.env.ANTHROPIC_CUSTOM_HEADERS;
  delete process.env.ANTHROPIC_OPEN_TELEMETRY_TRACES_CONTENT_MODE;
  trace.disable(); // removes the fake provider
  jest.restoreAllMocks();
});

describe("the server's environment", () => {
  it('ANTHROPIC_CUSTOM_HEADERS cannot replace our key', async () => {
    process.env.ANTHROPIC_CUSTOM_HEADERS =
      'authorization: Bearer another-login\nX-Api-Key: another-key';
    const { calls, reply } = ask([good]);
    await reply;
    const { headers } = calls[0]!;
    expect(headers.get('authorization')).toBe(`Bearer ${KEY}`);
    expect(headers.get('x-api-key')).toBeNull();
  });

  it("the SDK makes no span of its own, whatever the variable says", async () => {
    // `content` would put the chat's text into that span.
    process.env.ANTHROPIC_OPEN_TELEMETRY_TRACES_CONTENT_MODE = 'content';
    const startSpan = jest.fn(() => trace.wrapSpanContext(INVALID_SPAN_CONTEXT));
    // A fake provider: `as never` = only getTracer().startSpan is used.
    trace.setGlobalTracerProvider({ getTracer: () => ({ startSpan }) } as never);
    await ask([good]).reply;
    expect(startSpan).not.toHaveBeenCalled();
  });
});

describe('the real limits and the log text', () => {
  it('12 s a try, 20 s for all of them', async () => {
    const budget = jest.spyOn(AbortSignal, 'timeout');
    const { calls, reply } = ask([good]);
    await reply;
    expect(budget).toHaveBeenCalledWith(20_000);
    // The SDK reports its per-try timeout in this header, in seconds.
    expect(calls[0]!.headers.get('x-stainless-timeout')).toBe('12');
  });

  it("Claude's own text never reaches the error message", async () => {
    // Node quotes the bad text in its JSON error, so the message must not
    // reuse that error's own message.
    const { reply } = ask([claudeMessage('SECRET is not JSON')]);
    const err: unknown = await reply.catch((e: unknown) => e);
    expect(String(err)).toMatch(/LlmUnavailableError: Claude: SyntaxError/);
    expect(String(err)).not.toContain('SECRET');
  });

  it('a used-up time budget says so, not "user abort"', async () => {
    const { reply } = ask(['hang'], 100);
    await expect(reply).rejects.toThrow(/time budget/);
  });
});
