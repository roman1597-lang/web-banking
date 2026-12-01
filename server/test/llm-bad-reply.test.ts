// A reply that Claude sent but we can't use is its own error: the eval
// counts it as a miss, and reruns only an API error (D138). Everyone else
// sees the same error as before, with the same name in the logs.
import { describe, expect, it } from '@jest/globals';
import { LlmBadReplyError, LlmUnavailableError } from '../src/llm';
import { createClaudeLlm } from '../src/llm-claude';
import { claudeError, claudeMessage, fakeClaude } from './claude-helpers';

const KEY = ['sk', 'ant', 'test-only'].join('-');
const good = '{"kind":"answered","answer":"Hello."}';

/** The error from one question, when Claude's `fetch` plays `step`. */
function errorFrom(step: Parameters<typeof fakeClaude>[0]): Promise<unknown> {
  const llm = createClaudeLlm(KEY, { fetch: fakeClaude(step).fetch })!;
  const turns = [{ role: 'user' as const, content: 'Hi' }];
  return llm.answer({ system: 'Rules.', turns }).catch((e: unknown) => e);
}

describe('LlmBadReplyError', () => {
  it.each([
    ['another stop_reason', claudeMessage(good, 'pause_turn')],
    ['bad JSON', claudeMessage('{"kind":')],
    ['no text block', claudeMessage(null)],
    ['a wrong shape', claudeMessage('{"kind":"answered"}')],
  ])('%s', async (_name, step) => {
    const err = await errorFrom(step);
    expect(err).toBeInstanceOf(LlmBadReplyError);
    // Still a 503 to users, and the same name in the logs and traces.
    expect(err).toBeInstanceOf(LlmUnavailableError);
    expect(String(err)).toMatch(/^LlmUnavailableError: Claude: /);
  });

  it.each([
    ['a spend limit', claudeError(400, 'invalid_request_error')],
    ['overloaded', claudeError(529, 'overloaded_error')],
    ['no connection', 'down' as const],
    ['a broken API response', { status: 200, body: {} }],
  ])('not %s', async (_name, step) => {
    const err = await errorFrom(step);
    expect(err).toBeInstanceOf(LlmUnavailableError);
    expect(err).not.toBeInstanceOf(LlmBadReplyError);
  });
});
