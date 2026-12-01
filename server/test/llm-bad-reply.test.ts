// Two kinds of failed call have their own error, for the eval: a reply we
// can't use is a miss, and a used-up time budget is rerun and counted apart
// (D138, D156). Everyone else sees the same error as before, with the same
// name in the logs.
import { describe, expect, it } from '@jest/globals';
import {
  LlmBadReplyError,
  LlmTimeoutError,
  LlmUnavailableError,
} from '../src/llm';
import { createClaudeLlm } from '../src/llm-claude';
import { claudeError, claudeMessage, fakeClaude } from './claude-helpers';

const KEY = ['sk', 'ant', 'test-only'].join('-');
const good = '{"kind":"answered","answer":"Hello."}';

/** A good response, with some of the API's own fields changed. */
const broken = (change: object) => {
  const { status, body } = claudeMessage(good);
  return { status, body: { ...body, ...change } };
};

/** The error from one question, when Claude's `fetch` plays `step`. */
function errorFrom(
  step: Parameters<typeof fakeClaude>[0],
  totalMs?: number,
): Promise<unknown> {
  const { fetch } = fakeClaude(step);
  const llm = createClaudeLlm(KEY, { fetch, totalMs })!;
  const turns = [{ role: 'user' as const, content: 'Hi' }];
  return llm.answer({ system: 'Rules.', turns }).catch((e: unknown) => e);
}

describe('LlmBadReplyError', () => {
  it.each([
    ['another stop_reason', claudeMessage(good, 'pause_turn')],
    ['bad JSON', claudeMessage('{"kind":')],
    ['no text block', claudeMessage(null)],
    ['a wrong shape', claudeMessage('{"kind":"answered"}')],
    ['text that is not JSON', claudeMessage('SECRET')],
  ])('%s', async (_name, step) => {
    const err = await errorFrom(step);
    expect(err).toBeInstanceOf(LlmBadReplyError);
    // Still a 503 to users, and the same name in the logs and traces.
    expect(err).toBeInstanceOf(LlmUnavailableError);
    expect(String(err)).toMatch(/^LlmUnavailableError: Claude: /);
    expect(String(err)).not.toContain('SECRET');
  });

  it.each([
    ['a spend limit', claudeError(400, 'invalid_request_error')],
    ['overloaded', claudeError(529, 'overloaded_error')],
    ['no connection', 'down' as const],
    ['a server error', claudeError(500, 'api_error')],
    // Broken by the API, so not the model's reply.
    ['an empty response', broken({ content: undefined, usage: undefined })],
    ['no content', broken({ content: undefined })],
    ['no token counts', broken({ usage: {} })],
    ['no stop_reason', broken({ stop_reason: undefined })],
    ['a null stop_reason', broken({ stop_reason: null })],
    ['a text block with no text', broken({ content: [{ type: 'text' }] })],
  ])('not %s', async (_name, step) => {
    const err = await errorFrom(step);
    expect(err).toBeInstanceOf(LlmUnavailableError);
    expect(err).not.toBeInstanceOf(LlmBadReplyError);
  });
});

describe('LlmTimeoutError', () => {
  it('a used-up time budget, with the same name in the logs', async () => {
    const err = await errorFrom('hang', 50);
    expect(err).toBeInstanceOf(LlmTimeoutError);
    expect(err).not.toBeInstanceOf(LlmBadReplyError); // not a miss
    expect(err).toBeInstanceOf(LlmUnavailableError);
    const text = 'LlmUnavailableError: Claude: time budget used up';
    expect(String(err)).toBe(text);
    expect(await errorFrom('down')).not.toBeInstanceOf(LlmTimeoutError);
  });
});
