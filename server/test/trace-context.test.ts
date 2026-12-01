// What each trace says about its call (D153): its name, its environment and
// the chat it belongs to. The chat's thread id goes to the trace only, never
// to the model. The real Langfuse processor runs, with no network.
import { afterEach, describe, expect, it } from '@jest/globals';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import { traceEnvironment } from '../src/config-chat';
import { type Llm, LlmUnavailableError } from '../src/llm';
import { createClaudeLlm } from '../src/llm-claude';
import { startTracing, traceLlm } from '../src/tracing';
import { chatApp, demoLogin, FakeLlm, postChat } from './chat-helpers';
import { claudeMessage, fakeClaude } from './claude-helpers';
import { fileStore } from './mongo';

const settings = {
  publicKey: 'pk-test',
  secretKey: 'sk-test',
  baseUrl: 'https://langfuse.invalid', // `.invalid` = never a real host
};
const request = {
  system: 'Rules.',
  turns: [{ role: 'user' as const, content: 'Hi' }],
};

/** A fake model that also notes each thread id; `before` runs first. */
function noting(before: (call: number) => Promise<unknown> = async () => {}) {
  const fake = new FakeLlm();
  const ids: (string | undefined)[] = [];
  const llm: Llm = {
    async answer(req, threadId) {
      ids.push(threadId);
      await before(ids.length);
      return fake.answer(req);
    },
  };
  return { llm, ids };
}

afterEach(() => {
  setLangfuseTracerProvider(null); // tracing off again
  delete process.env.LANGFUSE_TRACING_ENVIRONMENT;
});

describe('a trace', () => {
  it('has a name, its environment and its chat, if it has one', async () => {
    // The code's value wins over the variable Langfuse reads by itself.
    process.env.LANGFUSE_TRACING_ENVIRONMENT = 'wrong';
    const exporter = new InMemorySpanExporter();
    const environment = 'production';
    const processor = startTracing({ ...settings, environment }, exporter);
    const llm = traceLlm(new FakeLlm(), 'claude-test');
    await llm.answer(request, 'thread-1');
    await llm.answer(request);
    await processor.forceFlush();
    const spans = exporter.getFinishedSpans();
    expect(spans.map((s) => s.name)).toEqual(Array(2).fill('answer-question'));
    expect(spans.map((s) => s.attributes['langfuse.environment'])).toEqual(
      Array(2).fill('production'),
    );
    expect(spans.map((s) => s.attributes['langfuse.trace.name'])).toEqual(
      Array(2).fill('answer-question'),
    );
    expect(spans[0]!.attributes['session.id']).toBe('thread-1');
    expect(spans[1]!.attributes).not.toHaveProperty('session.id');
  });

  it('says development unless told otherwise', async () => {
    process.env.LANGFUSE_TRACING_ENVIRONMENT = 'wrong';
    const exporter = new InMemorySpanExporter();
    const processor = startTracing(settings, exporter);
    await traceLlm(new FakeLlm(), 'claude-test').answer(request);
    await processor.forceFlush();
    const { attributes } = exporter.getFinishedSpans()[0]!;
    expect(attributes['langfuse.environment']).toBe('development');
  });

  it('of a failed call has its chat too', async () => {
    const exporter = new InMemorySpanExporter();
    const processor = startTracing(settings, exporter);
    const error = new LlmUnavailableError('Claude: RateLimitError 429');
    const llm = traceLlm(new FakeLlm([error]), 'claude-test');
    await expect(llm.answer(request, 'thread-1')).rejects.toBe(error);
    await processor.forceFlush();
    const { attributes } = exporter.getFinishedSpans()[0]!;
    expect(attributes['session.id']).toBe('thread-1');
  });

  it("is the live server's only under NODE_ENV=production", () => {
    expect(traceEnvironment({ NODE_ENV: 'production' })).toBe('production');
    expect(traceEnvironment({ NODE_ENV: 'test' })).toBe('development');
    expect(traceEnvironment({})).toBe('development');
  });

  it('keeps the thread id; neither the adapter nor Claude gets it', async () => {
    const { llm, ids } = noting();
    await traceLlm(llm, 'claude-test').answer(request, 'thread-1');
    expect(ids).toEqual([undefined]);
    const good = JSON.stringify({ kind: 'answered', answer: 'Hi.' });
    const fake = fakeClaude(claudeMessage(good));
    const key = ['sk', 'ant', 'test-only'].join('-');
    const claude = createClaudeLlm(key, { fetch: fake.fetch })!;
    await claude.answer(request, 'thread-1');
    const { url, body, headers } = fake.calls[0]!;
    const sent = JSON.stringify([url, body, [...headers]]);
    expect(sent).not.toContain('thread-1');
  });
});

describe("a chat's thread id", () => {
  it('is the saved one, from the first message on; a new chat has a new one', async () => {
    const { llm, ids } = noting();
    const { app, store, clock } = await chatApp(llm);
    const { email, cookie } = await demoLogin(app);
    await postChat(app, cookie, 'Q1');
    const owner = `account:${email}`;
    const saved = (await store.getChat(owner, clock.now()))?.threadId;
    expect(saved).toBeTruthy();
    // Q3 too: Q2 is asked before its own save could change the id.
    await postChat(app, cookie, 'Q2');
    await postChat(app, cookie, 'Q3');
    const other = await demoLogin(app);
    await postChat(app, other.cookie, 'Q1');
    expect(ids.slice(0, 3)).toEqual([saved, saved, saved]);
    expect(ids[3]).toBeTruthy();
    expect(ids[3]).not.toBe(saved);
  });

  it("is new in the same owner's next chat: never made from the owner", async () => {
    const { connection } = await fileStore();
    const { llm, ids } = noting();
    const { app } = await chatApp(llm);
    const { cookie } = await demoLogin(app);
    await postChat(app, cookie, 'Q1');
    await connection.collection('chats').deleteMany({});
    await postChat(app, cookie, 'Q1 again');
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(2);
  });

  it('is never reused when its chat is gone before the answer', async () => {
    const { connection } = await fileStore();
    // While the second question is answered, MongoDB's cleanup removes the
    // chat. The answer then starts a new one.
    const { llm, ids } = noting(async (call) => {
      if (call === 2) await connection.collection('chats').deleteMany({});
    });
    const { app, store, clock } = await chatApp(llm);
    const { email, cookie } = await demoLogin(app);
    await postChat(app, cookie, 'Q1');
    await postChat(app, cookie, 'Q2');
    const chat = await store.getChat(`account:${email}`, clock.now());
    expect(chat?.turns).toHaveLength(2);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[0]);
    expect(chat?.threadId).toBeTruthy();
    expect(chat?.threadId).not.toBe(ids[0]);
  });
});
