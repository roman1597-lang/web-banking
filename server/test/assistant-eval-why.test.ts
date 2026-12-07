// Why a try of an assistant case failed (D156, D144; #305's review): only
// Claude's own outages and timeouts are rerun; the model's miss stays a
// miss, a broken step rule stays broken, and our bug is no result.
import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from '@jest/globals';
import { GraphRecursionError } from '@langchain/langgraph';
import { BrokeSteps, whyFailed } from '../src/admin/assistant-eval-why';
import { RefusedReply, withCause } from '../src/assistant/run-graph';
import { ApiError } from '../src/errors';
import { unavailable } from '../src/services/chat';
import { badRequest, overloaded, timedOut } from './eval-run-helpers';

const in503 = (cause: unknown) => withCause(unavailable(), cause);
const headers = new Headers();

describe('a 503 by its cause', () => {
  it.each([
    ['a reply cut off', new RefusedReply('cut_off'), { outcome: 'cut_off' }],
    ['a reply not our JSON', new RefusedReply('bad_reply'), { outcome: 'bad_reply' }],
    ['a model looping past RUN_STEPS', new GraphRecursionError('loop'), { outcome: 'bad_reply' }],
    ["the run's budget spent", timedOut(), { rerun: 'timeout' }],
    ["the SDK's own timeout", new Anthropic.APIConnectionTimeoutError(), { rerun: 'timeout' }],
    ['a call aborted', new Anthropic.APIUserAbortError(), { rerun: 'timeout' }],
    ['Claude overloaded', overloaded(), { rerun: 'outage' }],
    ['too many requests', new Anthropic.RateLimitError(429, undefined, 'slow down', headers), { rerun: 'outage' }],
    ['no connection', new Anthropic.APIConnectionError({}), { rerun: 'outage' }],
    ['our bad request', badRequest(), { outcome: 'no_result' }],
    ['our own bug', new TypeError('x is undefined'), { outcome: 'no_result' }],
    ['no cause: a card our code could not settle', undefined, { outcome: 'no_result' }],
  ])('%s', (_, cause, why) => {
    expect(whyFailed(in503(cause))).toEqual(why);
  });
});

describe('anything else', () => {
  it('a rule the try broke before it failed stands', () => {
    expect(whyFailed(new BrokeSteps(['never']))).toEqual({ outcome: 'failed_steps', failed: ['never'] });
  });
  it('another status, or a plain error: no result', () => {
    expect(whyFailed(new ApiError(409, 'THREAD_BUSY', 'busy'))).toEqual({ outcome: 'no_result' });
    expect(whyFailed(new Error('the run left no trace'))).toEqual({ outcome: 'no_result' });
  });
  it('the cause is kept out of JSON, so no route can send it', () => {
    // A plain object, since JSON drops an Error's own message anyway.
    expect(JSON.stringify(in503({ sent: 'secret' }))).not.toContain('secret');
  });
});
