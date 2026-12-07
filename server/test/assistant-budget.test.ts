// The time budget of one assistant run (phase 9, box 94; exports/249,
// card 11): one signal for every model call of a run, its retries' waits
// included. It never stops a transfer that started: the bank is awaited,
// its result told, and the thread's lock (D174) held until then.
import { afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { AIMessage, type BaseMessage, HumanMessage } from '@langchain/core/messages';
import { MemorySaver } from '@langchain/langgraph';
import { RUN_MS, withBudget } from '../src/assistant/budget';
import { answerCard } from '../src/assistant/confirm';
import { buildAssistantGraph } from '../src/assistant/graph';
import { createAssistantModel } from '../src/assistant/model';
import { addAccount, card, openAsk, quietErrors, setUp, store } from './assistant-ask-helpers';
import { fakeClaude } from './claude-helpers';
import { ScriptedModel, toolCall } from './scripted-model';

beforeAll(async () => {
  await openAsk();
  await addAccount('dov@example.com', 0);
});
afterEach(() => {
  jest.restoreAllMocks(); // a spy never outlives its test
});
const logged = quietErrors();
const CUT = 'Assistant: the run failed: TimeoutError';
const pause = (ms: number) => new Promise((go) => setTimeout(go, ms));
const reply = (n: number) => new AIMessage(JSON.stringify({ kind: 'answered', answer: `ok ${n}` }));

/** Each call takes `ms`, then plays the script back; it ends early when
 * its signal aborts, as ChatAnthropic's does (the 429 test below). */
class SlowModel extends ScriptedModel {
  constructor(script: AIMessage[], readonly ms: number) {
    super(script);
  }
  override async _generate(messages: BaseMessage[], options?: this['ParsedCallOptions']) {
    await new Promise<void>((go, stop) => {
      const timer = setTimeout(go, this.ms);
      const end = () => (clearTimeout(timer), stop(options?.signal?.reason)); // a TimeoutError
      options?.signal?.addEventListener('abort', end, { once: true });
    });
    return super._generate(messages);
  }
}

/** A graph on the real ChatAnthropic, whose fetch is `fake`; `invoke`
 * runs one question within `ms`. */
function realClaude(fake: ReturnType<typeof fakeClaude>) {
  const model = createAssistantModel(['sk', 'ant', 'test-only'].join('-'), { fetch: fake.fetch })!;
  const graph = buildAssistantGraph({ model, checkpointer: new MemorySaver(), tools: [], system: 'Rules.' });
  const invoke = (ms: number) =>
    graph.invoke({ messages: [new HumanMessage('Hi')] }, withBudget({ configurable: { thread_id: 't-1' } }, ms));
  return { calls: fake.calls, invoke };
}

describe("one budget for a run's model calls", () => {
  it('30 s, and it covers the whole run, not each call: a call is cut, a 503; the thread is free after', async () => {
    expect(RUN_MS).toBe(30_000);
    const script = () => [toolCall('get_balance'), toolCall('get_balance', 'call-2'), reply(1)];
    const roomy = await setUp('amy@example.com', new SlowModel(script(), 200));
    expect(await roomy.askWith({ ...roomy.assistant, runMs: 5_000 }, 'Twice?')).toMatchObject({ kind: 'answered' });
    const model = new SlowModel(script(), 200); // each call fits in 500 ms; all 3 don't
    const tight = await setUp('ann@example.com', model);
    await expect(tight.askWith({ ...tight.assistant, runMs: 500 }, 'Twice?')).rejects.toMatchObject({ status: 503 });
    // A budget per call would let all 3 finish; under load the cut may come sooner.
    expect(model.seen.length).toBeLessThan(3);
    expect(logged()).toEqual([CUT]);
    // The lock (D174) was freed: the next message runs.
    expect(await tight.askWith({ ...tight.assistant, runMs: 5_000 }, 'Again?')).toMatchObject({ kind: 'answered' });
  });

  it("the run stops waiting for a 429's retry at the budget, and no second request goes out", async () => {
    const busy = { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } };
    const { calls, invoke } = realClaude(fakeClaude({ status: 429, body: busy, headers: { 'retry-after': '1' } }));
    const started = Date.now();
    await expect(invoke(300)).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(1_000); // before the retry-after
    await pause(1_500); // LangChain's own wait ends; the SDK refuses its retry
    expect(calls).toHaveLength(1);
  });

  it("a call that hangs ends at the budget, not at the SDK's 12 s", async () => {
    const { calls, invoke } = realClaude(fakeClaude('hang'));
    const started = Date.now();
    await expect(invoke(300)).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(calls).toHaveLength(1);
  });

  it('a call that would start past the budget never starts', async () => {
    const model = new ScriptedModel([reply(1)]);
    const graph = buildAssistantGraph({ model, checkpointer: new MemorySaver(), tools: [], system: 'Rules.' });
    const settings = withBudget({ configurable: { thread_id: 't-2' } }, 1);
    await pause(20);
    await expect(graph.invoke({ messages: [new HumanMessage('Hi')] }, settings)).rejects.toThrow();
    expect(model.seen).toHaveLength(0);
  });
});

describe('a transfer that started', () => {
  it('is awaited past the budget: its result is told, and the lock is held until then', async () => {
    const email = 'bea@example.com';
    const model = new ScriptedModel([card, reply(2)]);
    const parts = await setUp(email, model);
    const shown = await parts.ask('Send ₪10.50 to Dov.');
    const confirmationId = String(shown.confirmation?.confirmationId);
    let open!: () => void;
    const gate = new Promise<void>((go) => (open = go));
    let begun!: () => void;
    const started = new Promise<void>((go) => (begun = go));
    const commit = store.transfer.bind(store);
    jest.spyOn(store, 'transfer').mockImplementationOnce(async (...args) => {
      begun();
      await gate; // the bank is slow
      return commit(...args);
    });
    const tight = { ...parts.assistant, runMs: 100 };
    let settled = false;
    const yes = answerCard({ store }, tight, parts.asker, email, { confirmationId, confirm: true });
    void yes.then(() => (settled = true), () => (settled = true));
    // Counted from the transfer's start, which comes after the budget's: a
    // slow database before the run (a swap stall in the full suite) would
    // start the budget late, and Claude would be asked after all.
    await Promise.race([started, yes]); // a failure before the bank shows its own error
    await pause(300); // the budget is spent while the bank works
    expect(settled).toBe(false);
    await expect(parts.ask('Hi')).rejects.toMatchObject({ status: 409 });
    open();
    expect(await yes).toEqual({
      id: expect.any(String),
      kind: 'answered',
      answer: 'Sent ₪10.50 to dov@example.com.',
      votable: false,
      transfer: { status: 'sent' },
    }); // our words (D177): the spent budget let no call ask Claude for its own
    expect(model.seen).toHaveLength(1);
    expect(logged()).toEqual([CUT]);
    expect((await store.getAccount(email))?.balanceAgorot).toBe(100_000 - 1050);
  });
});
