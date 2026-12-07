// The eval's step reader (D166, D180): it gets Claude's exact tool calls
// from the run's spans, while what Langfuse gets stays masked (D167).
import { afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { consumeCallback } from '@langchain/core/callbacks/promises';
import { AIMessage } from '@langchain/core/messages';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { InMemorySpanExporter, type ReadableSpan } from '@opentelemetry/sdk-trace-base';
import { WORST_CALL } from '../src/admin/assistant-eval-spend';
import { EvalSteps } from '../src/admin/eval-steps';
import { startTracing } from '../src/tracing';
import { addAccount, carded, chatOf, openAsk, setUp } from './assistant-ask-helpers';
import { sendCall } from './assistant-transfer-helpers';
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
        duration: [0, 0],
        spanContext: () => ({ traceId: 't1' }),
      }) as unknown as ReadableSpan;
    steps.onEnd(span('not json'));
    steps.onEnd(span('{"tool_calls":[{"args":{}}]}'));
    steps.onEnd(span('{"content":"no call"}'));
    expect(steps.take('t1')?.map((step) => step.tool)).toEqual(['?', '?']);
    expect(steps.take('t1')).toBeUndefined(); // taken: unknown again
  });

  it("counts every call's tokens for the eval's cost (D181), one it can't see at its worst; nothing clears them", () => {
    const steps = new EvalSteps();
    const span = (usage: string, level = 'DEFAULT', seconds = 1) =>
      ({
        attributes: {
          'langfuse.observation.type': 'generation',
          'langfuse.observation.level': level,
          'langfuse.observation.output': '{"content":"x"}',
          'langfuse.observation.usage_details': usage,
        },
        duration: [seconds, 0],
        spanContext: () => ({ traceId: 't2' }),
      }) as unknown as ReadableSpan;
    steps.onEnd(span('{"input":12,"output":3,"total":15}'));
    // A cache read counts at the full input price, a write at twice it: the cost errs high.
    steps.onEnd(span('{"input":5,"input_cache_read":100,"input_cache_creation":10,"output":0}', 'ERROR'));
    steps.onEnd(span('not json')); // no usage and no error: nothing was sent
    steps.clear();
    expect(steps.tokens()).toEqual({ inputTokens: 137, outputTokens: 3 });
    const worst = (n: number) => ({
      inputTokens: 137 + n * WORST_CALL.inputTokens,
      outputTokens: 3 + n * WORST_CALL.outputTokens,
    });
    steps.onEnd(span('not json', 'ERROR')); // failed with no usage: both its sends may be billed
    expect(steps.tokens()).toEqual(worst(2));
    steps.onEnd(span('{"input":0,"output":0}', 'DEFAULT', 13)); // over a try's 12 s: a retry hid a try
    expect(steps.tokens()).toEqual(worst(3));
  });

  it("reads the tokens Langfuse's handler records for a real run", async () => {
    const { steps } = readerOn();
    const usage = { input_tokens: 40, output_tokens: 7, total_tokens: 47 };
    const answer = new AIMessage({ content: reply().content, usage_metadata: usage });
    const { ask } = await setUp('cid@example.com', new ScriptedModel([answer]));
    await ask('Hi');
    expect(steps.tokens()).toEqual({ inputTokens: 40, outputTokens: 7 });
  });

  it('a run with no call is read as none; a trace never seen is unknown', async () => {
    const { steps } = readerOn();
    const { ask } = await setUp('cy@example.com', new ScriptedModel([reply()]));
    await ask('Hi');
    expect(steps.take(await traceOf('cy@example.com'))).toEqual([]);
    expect(steps.take('0af7651916cd43dd8448eb211c80319c')).toBeUndefined();
  });

  it('marks the calls of a reply that D171 refused: none of them ran', async () => {
    const { steps } = readerOn();
    const card = { toEmail: 'dov@example.com', amountAgorot: 1050 };
    const calls = [
      { name: 'send_money', args: card, id: 'call-1', type: 'tool_call' as const },
      { name: 'get_balance', args: {}, id: 'call-2', type: 'tool_call' as const },
    ];
    const mixed = new AIMessage({ content: '', tool_calls: calls });
    const { ask } = await setUp('dee@example.com', new ScriptedModel([mixed, sendCall(card)]));
    await ask('Send ₪10.50 to Dov, and my balance?');
    expect(steps.take(await traceOf('dee@example.com'))).toEqual([
      { tool: 'send_money', args: card, refused: true },
      { tool: 'get_balance', args: {}, refused: true },
      { tool: 'send_money', args: card },
    ]);
  });

  it("a run returns with its trace and steps, even behind another's slow callback", async () => {
    const { steps } = readerOn();
    // LangChain's shared background queue, busy for 300 ms (#304's review).
    void consumeCallback(() => new Promise<void>((done) => setTimeout(done, 300)), false);
    await carded('eda@example.com');
    const card = { tool: 'send_money', args: { toEmail: 'dov@example.com', amountAgorot: 1050 } };
    expect(steps.take(await traceOf('eda@example.com'))).toEqual([card]);
  });
});
