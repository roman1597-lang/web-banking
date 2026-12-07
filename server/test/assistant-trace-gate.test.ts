// The gate every span passes before Langfuse's processor (box 95, D167;
// #303's review): it hands every span on, holds nothing after a run,
// gates a run under an eval's span too, and keeps the tree whole when
// parallel tools fail.
import { afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { LangfuseOtelSpanAttributes as A } from '@langfuse/core';
import { setLangfuseTracerProvider, startActiveObservation } from '@langfuse/tracing';
import { context } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { BasicTracerProvider, type SpanProcessor } from '@opentelemetry/sdk-trace-base';
import { AssistantSpans } from '../src/assistant/trace';
import { addAccount, carded, chatOf, openAsk, quietErrors, setUp, store } from './assistant-ask-helpers';
import { calls } from './assistant-transfer-helpers';
import { ScriptedModel, toolCall } from './scripted-model';
import { reply, isRoot, LEAK, tracingOn, valuesIn } from './trace-helpers';

beforeAll(async () => {
  await openAsk();
  await addAccount('dov@example.com', 0);
});
const logged = quietErrors();
afterEach(() => {
  setLangfuseTracerProvider(null); // tracing off again
});

describe('the gate', () => {
  it('hands every span on, and holds nothing after a run: an answer, a failure, a paused card', async () => {
    let started = 0;
    let ended = 0;
    const next = {
      onStart: () => void started++,
      onEnd: () => void ended++,
      forceFlush: async () => undefined,
      shutdown: async () => undefined,
    } as SpanProcessor;
    const gate = new AssistantSpans(next);
    setLangfuseTracerProvider(new BasicTracerProvider({ spanProcessors: [gate] }));
    const { ask } = await setUp('hal@example.com', new ScriptedModel([toolCall('get_balance'), reply()]));
    await ask('Balance?');
    await expect(ask('Again?')).rejects.toMatchObject({ status: 503 }); // the script is used up
    expect(logged()).toEqual(['Assistant: the run failed: Error']);
    await carded('hed@example.com'); // the run pauses at the card
    expect(gate.held).toBe(0);
    expect(started).toBeGreaterThan(10);
    expect(ended).toBe(started); // Langfuse's processor forgets a span only at its end
  });

  it("a run under an eval's span is gated too, its parent kept", async () => {
    const sent = tracingOn();
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
    try {
      const { ask } = await setUp('kai@example.com', new ScriptedModel([toolCall('get_balance'), reply()]));
      await startActiveObservation('experiment-item', async () => {
        await ask('Balance? I am kai@example.com.');
      });
    } finally {
      context.disable();
    }
    const spans = await sent();
    const item = spans.find((span) => span.name === 'experiment-item');
    const run = spans.find((span) => span.name === 'assistant-turn');
    expect(spans.map((span) => span.name).sort()).toEqual([
      'ScriptedModel', 'ScriptedModel', 'assistant-turn', 'experiment-item', 'get_balance',
    ]);
    expect(run?.parentSpanContext?.spanId).toBe(item?.spanContext().spanId);
    expect(run?.attributes[A.TRACE_SESSION_ID]).toBe((await chatOf('kai@example.com'))?.threadId);
    for (const value of valuesIn(spans.filter((span) => span !== item))) expect(value).not.toMatch(LEAK);
  });

  it('parallel tools, one throws: every span sent points to a span sent', async () => {
    const sent = tracingOn();
    const both = calls(['get_recent_transactions', {}], ['get_balance', {}]);
    const { ask } = await setUp('lea@example.com', new ScriptedModel([both, reply()]));
    jest.spyOn(store, 'getAccount').mockRejectedValueOnce(new Error('down'));
    await expect(ask('All of it?')).rejects.toMatchObject({ status: 503 });
    expect(logged()).toEqual(['Assistant: the run failed: Error']);
    const spans = await sent();
    const ids = new Set(spans.map((span) => span.spanContext().spanId));
    for (const span of spans.filter((span) => !isRoot(span))) {
      expect(ids.has(String(span.parentSpanContext?.spanId))).toBe(true);
    }
  });

  it("a transactions result: amounts, dates and the other person's email replaced", async () => {
    const sent = tracingOn();
    const { answer, ask } = await carded('max@example.com', [reply(), toolCall('get_recent_transactions'), reply()]);
    await answer(true); // one transfer, to Dov
    await ask('My transactions?');
    const spans = await sent();
    const tool = String(spans.find((span) => span.name === 'get_recent_transactions')?.attributes[A.OBSERVATION_OUTPUT]);
    expect(tool).toContain('counterparty');
    expect(tool).toContain('[email]');
    for (const value of valuesIn(spans)) expect(value).not.toMatch(LEAK);
  });
});
