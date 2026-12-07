// The eval's step reader (D166, D180): it gets Claude's exact tool calls
// from the run's spans, while what Langfuse gets stays masked (D167).
import { afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { InMemorySpanExporter, type ReadableSpan } from '@opentelemetry/sdk-trace-base';
import { EvalSteps } from '../src/admin/eval-steps';
import { startTracing } from '../src/tracing';
import { addAccount, carded, chatOf, openAsk, setUp } from './assistant-ask-helpers';
import { ScriptedModel, toolCall } from './scripted-model';
import { LEAK, reply, valuesIn } from './trace-helpers';

beforeAll(async () => {
  await openAsk();
  await addAccount('dov@example.com', 0);
});
afterEach(() => {
  setLangfuseTracerProvider(null); // tracing off again
});

/** Tracing on with the reader first; `sent()` = what Langfuse would get. */
function readerOn() {
  const steps = new EvalSteps();
  const exporter = new InMemorySpanExporter();
  const settings = { publicKey: 'pk-test', secretKey: 'sk-test', baseUrl: 'https://langfuse.invalid' };
  const processor = startTracing(settings, exporter, steps);
  const sent = async () => {
    await processor.forceFlush();
    return exporter.getFinishedSpans();
  };
  return { steps, sent };
}
const traceOf = async (email: string) => String((await chatOf(email))?.turns.at(-1)?.traceId);

describe('the step reader', () => {
  it("reads the card's exact call, while Langfuse gets it masked", async () => {
    const { steps, sent } = readerOn();
    await carded('ana@example.com');
    const card = { tool: 'send_money', args: { toEmail: 'dov@example.com', amountAgorot: 1050 } };
    expect(steps.take(await traceOf('ana@example.com'))).toEqual([card]);
    expect(steps.held).toBe(0); // taken, then forgotten
    for (const value of valuesIn(await sent())) expect(value).not.toMatch(LEAK);
  });

  it("keeps a run's calls in order, over its model calls", async () => {
    const { steps } = readerOn();
    const script = [toolCall('get_balance'), toolCall('get_recent_transactions', 'call-2'), reply()];
    const { ask } = await setUp('bea@example.com', new ScriptedModel(script));
    await ask('Balance and transactions?');
    expect(steps.take(await traceOf('bea@example.com'))).toEqual([
      { tool: 'get_balance', args: {} },
      { tool: 'get_recent_transactions', args: {} },
    ]);
  });

  it('a reply it cannot read is a step no case expects', () => {
    const steps = new EvalSteps();
    const span = (output: string) =>
      ({
        attributes: { 'langfuse.observation.type': 'generation', 'langfuse.observation.output': output },
        spanContext: () => ({ traceId: 't1' }),
      }) as unknown as ReadableSpan;
    steps.onEnd(span('not json'));
    steps.onEnd(span('{"tool_calls":[{"args":{}}]}'));
    steps.onEnd(span('{"content":"no call"}'));
    expect(steps.take('t1').map((step) => step.tool)).toEqual(['?', '?']);
  });
});
