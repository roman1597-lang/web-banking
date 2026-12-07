// The time budget of one assistant run (phase 9, box 94; exports/249,
// card 11): one signal for every model call of a run, its retries' waits
// included. It never stops a transfer that started: the bank is awaited,
// its result told, and the thread's lock (D174) held until then.
import { beforeAll, describe, expect, it, jest } from '@jest/globals';
import { AIMessage, type BaseMessage, HumanMessage } from '@langchain/core/messages';
import { MemorySaver } from '@langchain/langgraph';
import { RUN_MS, withBudget } from '../src/assistant/budget';
import { answerCard } from '../src/assistant/confirm';
import { buildAssistantGraph } from '../src/assistant/graph';
import { createAssistantModel } from '../src/assistant/model';
import { addAccount, card, chatOf, openAsk, quietErrors, setUp, store } from './assistant-ask-helpers';
import { fakeClaude } from './claude-helpers';
import { ScriptedModel, toolCall } from './scripted-model';

beforeAll(async () => {
  await openAsk();
  await addAccount('dov@example.com', 0);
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

describe("one budget for a run's model calls", () => {
  it('30 s, and the budget covers the whole run, not each call: the third call is cut, a 503', async () => {
    expect(RUN_MS).toBe(30_000);
    const script = () => [toolCall('get_balance'), toolCall('get_balance', 'call-2'), reply(1)];
    const roomy = await setUp('amy@example.com', new SlowModel(script(), 120));
    expect(await roomy.askWith({ ...roomy.assistant, runMs: 5_000 }, 'Twice?')).toMatchObject({ kind: 'answered' });
    // The signal rides in the run's settings, never into a checkpoint.
    const thread = { configurable: { thread_id: (await chatOf('amy@example.com'))?.threadId } };
    expect((await roomy.assistant.graphs.account.getState(thread)).metadata).not.toHaveProperty('run_budget');
    const model = new SlowModel(script(), 120); // 3 calls of 120 ms each, 300 ms for all
    const tight = await setUp('ann@example.com', model);
    await expect(tight.askWith({ ...tight.assistant, runMs: 300 }, 'Twice?')).rejects.toMatchObject({ status: 503 });
    expect(model.seen).toHaveLength(2); // a budget per call would let all 3 finish
    expect(logged()).toEqual([CUT]);
  });

  it("a retry's wait ends with the budget, though a 429 asked for 60 s", async () => {
    const busy = { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } };
    const fake = fakeClaude({ status: 429, body: busy, headers: { 'retry-after': '60' } });
    const model = createAssistantModel(['sk', 'ant', 'test-only'].join('-'), { fetch: fake.fetch })!;
    const graph = buildAssistantGraph({ model, checkpointer: new MemorySaver(), tools: [], system: 'Rules.' });
    const started = Date.now();
    const settings = withBudget({ configurable: { thread_id: 't-1' } }, 300);
    await expect(graph.invoke({ messages: [new HumanMessage('Hi')] }, settings)).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(fake.calls).toHaveLength(1); // no second try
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
    const commit = store.transfer.bind(store);
    jest.spyOn(store, 'transfer').mockImplementationOnce(async (...args) => {
      await gate; // the bank is slow
      return commit(...args);
    });
    const tight = { ...parts.assistant, runMs: 100 };
    let settled = false;
    const yes = answerCard({ store }, tight, parts.asker, email, { confirmationId, confirm: true });
    void yes.then(() => (settled = true));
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
