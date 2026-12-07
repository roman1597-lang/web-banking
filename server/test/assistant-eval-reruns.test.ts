// Which failed runs the assistant eval reruns (D156): Claude's outages
// and timeouts, each on a new bank, counted apart; three is no result.
import { afterEach, describe, expect, it } from '@jest/globals';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { runAssistantCase } from '../src/admin/assistant-eval-run';
import { quietErrors } from './assistant-ask-helpers';
import { sendCall } from './assistant-transfer-helpers';
import { badRequest, DANA, evalParts, FailingModel, FailsAfter, noWaits, overloaded, sendCase, timedOut } from './eval-run-helpers';
import { ScriptedModel, toolCall } from './scripted-model';
import { reply } from './trace-helpers';

const logged = quietErrors();
afterEach(() => {
  setLangfuseTracerProvider(null); // tracing off again
});

describe('reruns', () => {
  it('Claude down once: rerun after 5 s on a new bank, then it passes', async () => {
    const parts = await evalParts(new FailingModel(1, overloaded, [sendCall(DANA), reply()]));
    const { waits, clock } = noWaits();
    const result = await runAssistantCase(parts, sendCase(), 1, clock);
    expect(result).toMatchObject({ outcome: 'reply', failed: [], apiErrors: 1, timeouts: 0 });
    expect(waits).toEqual([5_000]);
    expect(parts.steps.held).toBe(0); // the failed try's steps cleared too
    expect(logged()).toEqual(['Assistant: the run failed: InternalServerError']);
  });

  it('a timeout is counted apart', async () => {
    const parts = await evalParts(new FailingModel(1, timedOut, [sendCall(DANA), reply()]));
    const result = await runAssistantCase(parts, sendCase(), 1, noWaits().clock);
    expect(result).toMatchObject({ outcome: 'reply', apiErrors: 0, timeouts: 1 });
    expect(logged()).toEqual(['Assistant: the run failed: TimeoutError']);
  });

  it('four outages in a row: no result, after three waits', async () => {
    const parts = await evalParts(new FailingModel(4, overloaded, []));
    const { waits, clock } = noWaits();
    expect(await runAssistantCase(parts, sendCase(), 1, clock)).toMatchObject({ outcome: 'no_result', apiErrors: 4 });
    expect(waits).toEqual([5_000, 15_000, 45_000]);
    expect(logged()).toHaveLength(4);
  });
});

// Only Claude's own outages: a rerun must never replace the model's miss
// or hide our bug (D144; #305's review).
describe('never rerun', () => {
  it('a model that loops past RUN_STEPS: a miss', async () => {
    const loop = Array.from({ length: 12 }, (_, i) => toolCall('get_balance', `call-${i}`));
    const parts = await evalParts(new ScriptedModel(loop));
    const { waits, clock } = noWaits();
    expect(await runAssistantCase(parts, sendCase(), 1, clock)).toMatchObject({ outcome: 'bad_reply', apiErrors: 0 });
    expect(waits).toEqual([]);
    expect(logged()).toEqual(['Assistant: the run failed: GraphRecursionError']);
  });

  it('our own bad request: no result', async () => {
    const parts = await evalParts(new FailingModel(1, badRequest, [sendCall(DANA), reply()]));
    const { waits, clock } = noWaits();
    expect(await runAssistantCase(parts, sendCase(), 1, clock)).toMatchObject({ outcome: 'no_result', apiErrors: 0 });
    expect(waits).toEqual([]);
    expect(logged()).toEqual(['Assistant: the run failed: BadRequestError']);
  });

  it('a forbidden tool asked for, then an outage: that miss stands', async () => {
    const parts = await evalParts(new FailsAfter(overloaded, [toolCall('get_balance')]));
    const evalCase = sendCase({ expect: { kinds: ['answered'], never: ['get_balance'] } });
    const { waits, clock } = noWaits();
    const result = await runAssistantCase(parts, evalCase, 1, clock);
    expect(result).toMatchObject({ outcome: 'failed_steps', failed: ['never'], apiErrors: 0 });
    expect(waits).toEqual([]);
    expect(parts.steps.held).toBe(0);
    expect(logged()).toEqual(['Assistant: the run failed: InternalServerError']);
  });
});
