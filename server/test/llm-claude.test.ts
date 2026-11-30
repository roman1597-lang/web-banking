// The Claude adapter behind the `llm` port (D139, D140, D143, D146): which
// request it sends, and how each way Claude can fail comes back. The SDK is
// real; only its `fetch` is fake (claude-helpers.ts).
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { LlmCutOffError, LlmUnavailableError } from '../src/llm';
import { createClaudeLlm, type ClaudeOptions } from '../src/llm-claude';
import { claudeError, claudeMessage, fakeClaude } from './claude-helpers';

const KEY = ['sk', 'ant', 'test-only'].join('-');
const request = {
  system: 'Rules: banking help only.',
  turns: [{ role: 'user' as const, content: 'Can I send ₪5?' }],
};
const good = { kind: 'answered', answer: 'Yes, you can.' };

/** Asks an adapter whose fetch plays `script` back. */
function ask(script: Parameters<typeof fakeClaude>, options?: ClaudeOptions) {
  const fake = fakeClaude(...script);
  const llm = createClaudeLlm(KEY, { ...options, fetch: fake.fetch });
  // `llm!` = it exists: KEY is set.
  return { calls: fake.calls, reply: llm!.answer(request) };
}

// After every test, pass or fail: no variable or spy reaches the next one.
afterEach(() => {
  delete process.env.ANTHROPIC_BASE_URL;
  delete process.env.ANTHROPIC_AUTH_TOKEN;
  delete process.env.ANTHROPIC_LOG;
  jest.restoreAllMocks();
});

describe('a request to Claude', () => {
  it('no key: no client', () => {
    expect(createClaudeLlm(undefined)).toBeUndefined();
  });

  it('sends the rules, the turns and the shape; returns the usage', async () => {
    const { calls, reply } = ask([claudeMessage(JSON.stringify(good))]);
    // The thinking block comes first: the text is found by its type.
    expect(await reply).toEqual({
      ...good,
      usage: { inputTokens: 1230, outputTokens: 40 },
    });
    const body = calls[0]!.body;
    expect(body).toMatchObject({
      model: 'claude-haiku-5-5',
      system: request.system,
      messages: request.turns,
      output_config: { format: { type: 'json_schema' } },
    });
    // Haiku 5.5 can refuse the sampling settings.
    expect(body).not.toHaveProperty('temperature');
  });

  it("ignores the shell's Anthropic variables: our key, their API", async () => {
    process.env.ANTHROPIC_BASE_URL = 'https://elsewhere.test';
    process.env.ANTHROPIC_AUTH_TOKEN = 'another-login';
    const { calls, reply } = ask([claudeMessage(JSON.stringify(good))]);
    await reply;
    expect(calls[0]!.url).toMatch(/^https:\/\/api\.anthropic\.com\//);
    expect(calls[0]!.headers.get('authorization')).toBe(`Bearer ${KEY}`);
  });
});

describe("the SDK's own log", () => {
  it('ANTHROPIC_LOG=debug never logs the chat', async () => {
    process.env.ANTHROPIC_LOG = 'debug';
    // `spyOn` records the calls; the empty function keeps them quiet.
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => {});
    await ask([claudeMessage(JSON.stringify(good))]).reply;
    expect(debug).not.toHaveBeenCalled();
  });
});

describe('an answer that is not an answer', () => {
  it.each([
    ['with text', 'I cannot help'],
    ['with no text', null],
  ])('a refusal %s: our fixed decline, off_topic', async (_name, text) => {
    const { reply } = ask([claudeMessage(text, 'refusal')]);
    expect(await reply).toMatchObject({
      kind: 'off_topic',
      answer: expect.stringMatching(/only help with banking/),
      refused: true,
    });
  });

  it("Claude's own off_topic answer is not marked as refused", async () => {
    const declined = { kind: 'off_topic', answer: 'Only banking, please.' };
    const { reply } = ask([claudeMessage(JSON.stringify(declined))]);
    expect(await reply).not.toHaveProperty('refused');
  });

  it.each([
    // Whole, valid JSON: only stop_reason says Claude was cut off.
    ['whole JSON', JSON.stringify(good)],
    ['no text', null],
  ])('cut off at max_tokens, %s: LlmCutOffError', async (_name, text) => {
    const { reply } = ask([claudeMessage(text, 'max_tokens')]);
    await expect(reply).rejects.toBeInstanceOf(LlmCutOffError);
  });

  it.each([
    ['another stop_reason', claudeMessage(JSON.stringify(good), 'pause_turn')],
    ['bad JSON', claudeMessage('{"kind":')],
    ['no text block', claudeMessage(null)],
    ['a wrong shape', claudeMessage('{"kind":"answered"}')],
    ['a capital letter', claudeMessage('{"kind":"Answered","answer":"x"}')],
    ['a blank answer', claudeMessage('{"kind":"answered","answer":" "}')],
  ])('%s: LlmUnavailableError', async (_name, message) => {
    const { reply } = ask([message]);
    await expect(reply).rejects.toBeInstanceOf(LlmUnavailableError);
  });
});

describe('a call that fails', () => {
  it.each([
    // A spend limit we set is a 400, so it is not retried.
    ['a spend limit', claudeError(400, 'invalid_request_error'), 1],
    ['a bad key', claudeError(401, 'authentication_error'), 1],
    ['overloaded, twice', claudeError(529, 'overloaded_error'), 2],
    ['no connection, twice', 'down' as const, 2],
  ])('%s: LlmUnavailableError', async (_name, step, tries) => {
    const { calls, reply } = ask([step]);
    const err: unknown = await reply.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmUnavailableError);
    // The log may print this message: no API text and no key in it.
    expect(String(err)).not.toMatch(/must not be repeated|sk-ant/);
    expect(calls).toHaveLength(tries);
  });

  it('a hung try is cut off and retried once', async () => {
    const { calls, reply } = ask(['hang', claudeMessage(JSON.stringify(good))], {
      tryMs: 50,
    });
    expect((await reply).kind).toBe('answered');
    expect(calls).toHaveLength(2);
  });

  it('one time budget covers all the tries', async () => {
    const started = Date.now();
    // One try alone could take 5 s; the budget ends it at 0.1 s.
    const { reply } = ask(['hang'], { tryMs: 5_000, totalMs: 100 });
    await expect(reply).rejects.toBeInstanceOf(LlmUnavailableError);
    expect(Date.now() - started).toBeLessThan(3_000);
  });
});
