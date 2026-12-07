// The assistant's traces in Langfuse (phase 9, box 95; D167, exports/249
// card 12): one trace a run, in the chat's session, with only the spans
// that show what the agent did, and no value from the account in any of
// them. The real Langfuse processor runs; its exporter keeps the spans in
// memory, so nothing reaches the network.
import { afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { LangfuseOtelSpanAttributes as A } from '@langfuse/core';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { addAccount, carded, chatOf, openAsk, quietErrors, setUp, store } from './assistant-ask-helpers';
import { ScriptedModel, toolCall } from './scripted-model';
import { reply, isRoot, LEAK, namesIn, traceOf, tracingOn, valuesIn } from './trace-helpers';

beforeAll(async () => {
  await openAsk();
  await addAccount('dov@example.com', 0);
});
const logged = quietErrors();
afterEach(() => {
  setLangfuseTracerProvider(null); // tracing off again
});
const lastTurn = async (email: string) => (await chatOf(email))?.turns.at(-1);

describe('one trace a run', () => {
  it('the run, its model calls and its tool, all under the run; the chat as its session; 5 units', async () => {
    const sent = tracingOn();
    const email = 'ada@example.com';
    const { ask } = await setUp(email, new ScriptedModel([toolCall('get_balance'), reply()]));
    const answered = await ask('My balance? I am ada@example.com, code 482913.');
    const spans = await sent();
    // No wrapper span (the graph's start, an edge's router, a node that
    // holds only its model call or its tools): Langfuse counts the trace
    // and each span, so this message costs 5 of the free 50,000 a month.
    const [root] = spans.filter(isRoot);
    expect(namesIn(spans, root)).toEqual(['ScriptedModel', 'ScriptedModel', 'assistant-turn', 'get_balance']);
    for (const span of spans.filter((span) => span !== root)) {
      expect(span.parentSpanContext?.spanId).toBe(root.spanContext().spanId);
    }
    expect(root.attributes[A.TRACE_SESSION_ID]).toBe((await chatOf(email))?.threadId);
    // The answer keeps its trace (D145), so it can be voted on.
    expect(answered).toMatchObject({ kind: 'answered', votable: true });
    expect((await lastTurn(email))?.traceId).toBe(traceOf(root));
  });

  it('no value leaves: every number and email replaced, in every span; the shape stays', async () => {
    const sent = tracingOn();
    const { ask } = await setUp('bob@example.com', new ScriptedModel([toolCall('get_balance'), reply()]));
    await ask('My balance? I am bob@example.com, code 482913.');
    const spans = await sent();
    const values = valuesIn(spans);
    expect(values.length).toBeGreaterThan(8);
    for (const value of values) expect(value).not.toMatch(LEAK);
    const tool = spans.find((span) => span.name === 'get_balance');
    expect(String(tool?.attributes[A.OBSERVATION_OUTPUT])).toContain('balanceAgorot\\":[amount]');
    const root = spans.find(isRoot);
    expect(String(root?.attributes[A.OBSERVATION_INPUT])).toContain('I am [email] code [amount].') // the comma goes with the email (mask.ts);
  });

  it("a tool that throws: its error leaves by its name, never its text", async () => {
    const sent = tracingOn();
    const { ask } = await setUp('eli@example.com', new ScriptedModel([toolCall('get_balance'), reply()]));
    const hostile = new Error('host db.internal:27017 said no for eli@example.com');
    jest.spyOn(store, 'getAccount').mockRejectedValueOnce(hostile);
    await expect(ask('Balance?')).rejects.toMatchObject({ status: 503 });
    expect(logged()).toEqual(['Assistant: the run failed: Error']);
    const spans = await sent();
    const statuses = spans.map((span) => span.attributes[A.OBSERVATION_STATUS_MESSAGE]).filter(Boolean);
    expect(statuses.length).toBeGreaterThan(0);
    expect(new Set(statuses)).toEqual(new Set(['Error']));
    expect(JSON.stringify(spans.map((span) => span.attributes))).not.toMatch(/db\.internal|eli@/);
  });
});

describe('a card and its yes', () => {
  it('two traces in one session; the transfer steps show; the yes points to its own', async () => {
    const sent = tracingOn();
    const email = 'fay@example.com';
    const { answer } = await carded(email);
    const yes = await answer(true);
    const spans = await sent();
    const [asked, paid] = spans.filter(isRoot);
    expect(namesIn(spans, asked)).toEqual(['ScriptedModel', 'assistant-turn', 'confirm', 'propose']);
    expect(namesIn(spans, paid)).toEqual(['ScriptedModel', 'assistant-turn', 'confirm']);
    const { threadId } = (await chatOf(email)) ?? {};
    for (const root of [asked, paid]) expect(root.attributes[A.TRACE_SESSION_ID]).toBe(threadId);
    // The card's steps hold both emails, the amount and the expiry: masked.
    for (const value of valuesIn(spans)) expect(value).not.toMatch(LEAK);
    expect(yes).toMatchObject({ votable: true, transfer: { status: 'sent' } });
    expect((await lastTurn(email))?.traceId).toBe(traceOf(paid));
  });
});

describe('which answers keep a trace', () => {
  it('our words after a failed run: no trace id, no vote', async () => {
    tracingOn();
    const email = 'oz@example.com';
    const { answer } = await carded(email, []); // Claude has no reply after the yes
    const yes = await answer(true);
    expect(yes).toMatchObject({ answer: 'Sent ₪10.50 to dov@example.com.', votable: false });
    expect(logged()).toEqual(['Assistant: the run failed: Error']);
    expect((await lastTurn(email))?.traceId).toBeUndefined();
  });

  it('a new message cancels a card, then its run fails: no trace id, no vote', async () => {
    tracingOn();
    const email = 'ivy@example.com';
    const { ask } = await carded(email, []); // Claude has no reply after the card
    expect(await ask('Something else')).toMatchObject({ transfer: { status: 'cancelled' }, votable: false });
    expect(logged()).toEqual(['Assistant: the run failed: Error']);
    expect((await lastTurn(email))?.traceId).toBeUndefined();
  });

  it('an answer whose save failed cannot be voted on', async () => {
    tracingOn();
    const { answer } = await carded('ned@example.com', [reply()]);
    jest.spyOn(store, 'addToChat').mockRejectedValueOnce(new Error('down'));
    expect(await answer(true)).toMatchObject({ transfer: { status: 'sent' }, votable: false });
    expect(logged()).toEqual(['Assistant: the answer was not saved: Error']);
  });
});

describe('tracing off', () => {
  it('no trace id; the answer cannot be voted on', async () => {
    const email = 'gil@example.com';
    const { ask } = await setUp(email, new ScriptedModel([reply()]));
    expect(await ask('Hi')).toMatchObject({ kind: 'answered', votable: false });
    expect((await lastTurn(email))?.traceId).toBeUndefined();
  });
});
