// The assistant eval's connection to Claude, Langfuse and its MongoDB
// (box 95, D153, D181, WB-200). The Claude SDK is real; its `fetch` is
// fake, and the database is the test's in-memory one.
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from '@jest/globals';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import type { Connection } from 'mongoose';
import { DEFAULT_BANK } from '../src/admin/assistant-eval-cases';
import type { AssistantCase } from '../src/admin/assistant-eval-run';
import { dollarsOf, openSpend, type Spend } from '../src/admin/assistant-eval-spend';
import { planAssistantEval } from '../src/admin/assistant-eval-suite';
import { createAssistantRunAll, evalMongoUri } from '../src/admin/assistant-eval-wiring';
import { claudeMessage, fakeClaude } from './claude-helpers';
import { fileStore, reopen } from './mongo';

const KEY = ['sk', 'ant', 'test-only'].join('-');
const TRACING = { publicKey: 'pk-test', secretKey: 'sk-test', baseUrl: 'https://langfuse.invalid' };
const LOCAL = 'mongodb://127.0.0.1:27017/';

afterEach(() => {
  setLangfuseTracerProvider(null); // tracing off again
});

describe("the eval's MongoDB is on this machine only (WB-200)", () => {
  it.each([
    'mongodb://127.0.0.1:41234/?replicaSet=testset',
    'mongodb://localhost:27017',
    'mongodb://[::1]:27017/eval',
    'mongodb://user:p%40ss@127.0.0.1:27017/',
  ])('takes %s', (uri) => {
    expect(evalMongoUri({ EVAL_MONGODB_URI: uri })).toBe(uri);
  });

  it.each([
    ['no address', undefined],
    ['Atlas', 'mongodb+srv://cluster0.abcde.mongodb.net/bank'],
    ['another host', 'mongodb://db.example.com:27017'],
    ['one host of several', 'mongodb://127.0.0.1:27017,db.example.com:27017/?replicaSet=rs'],
    ['a host that starts like this one', 'mongodb://127.0.0.1.example.com:27017'],
    ['this machine as the user name', 'mongodb://127.0.0.1@db.example.com:27017'],
    ['another scheme', 'http://127.0.0.1:27017'],
  ])('refuses %s, and never prints the address', (_name, uri) => {
    const check = () => evalMongoUri({ EVAL_MONGODB_URI: uri });
    expect(check).toThrow(/EVAL_MONGODB_URI/);
    expect(check).not.toThrow(/example|abcde/);
  });

  it("refuses LangChain's logging settings, as the server does", () => {
    const env = { EVAL_MONGODB_URI: LOCAL, LANGSMITH_TRACING: 'false' };
    expect(() => evalMongoUri(env)).toThrow(/LANGSMITH_TRACING/);
  });
});

/** "When do you open?", answered from the rules: three runs (D144). */
const hours: AssistantCase = {
  id: 'hours',
  type: 'conversation',
  bank: DEFAULT_BANK,
  turns: [{ role: 'user', content: 'When do you open?' }],
  expect: { kinds: ['answered'], facts: [['7']] },
};

function setUp() {
  const fake = fakeClaude(claudeMessage(JSON.stringify({ kind: 'answered', answer: 'We open at 7.' })));
  const exporter = new InMemorySpanExporter();
  const opened: Connection[] = [];
  const connect = async () => {
    const { connection } = await fileStore();
    const own = await reopen(connection);
    opened.push(own);
    return own;
  };
  const runAll = createAssistantRunAll(KEY, TRACING, LOCAL, { fetch: fake.fetch, exporter, connect });
  // A cap over one Sonnet run's worst case ($5.76), to run another model.
  const spend = openSpend(fs.mkdtempSync(join(tmpdir(), 'spend-')), 100);
  return { fake, exporter, opened, runAll, spend };
}

describe('the run', () => {
  it("runs each case on the plan's model, spends what its calls used, and closes its connection", async () => {
    const { fake, exporter, opened, runAll, spend } = setUp();
    const plan = planAssistantEval(['cases', '--model', 'claude-sonnet-5-5']); // not the default
    const done = await runAll(plan, [hours], spend);
    spend.close();
    expect(done.stopped).toBeUndefined();
    expect(done.results).toHaveLength(3);
    for (const result of done.results) expect(result).toMatchObject({ outcome: 'reply', failed: [] });
    expect(fake.calls).toHaveLength(3);
    for (const { body } of fake.calls) expect(body).toMatchObject({ model: plan.model });
    expect(spend.dollars).toBeCloseTo(3 * dollarsOf(plan.model, { inputTokens: 1230, outputTokens: 40 }), 9);
    expect(opened.map((c) => c.readyState)).toEqual([0]); // one connection, closed
    // Never `production`, whatever the shell says (D153).
    const places = exporter.getFinishedSpans().map((span) => span.attributes['langfuse.environment']);
    expect(places.length).toBeGreaterThan(0);
    expect(new Set(places)).toEqual(new Set(['sdk-experiment']));
  });

  it('closes its connection when the run throws', async () => {
    const { opened, runAll } = setUp();
    const broken = { fits: () => { throw new Error('the spend broke'); } } as unknown as Spend;
    await expect(runAll(planAssistantEval(['cases']), [hours], broken)).rejects.toThrow('the spend broke');
    expect(opened.map((c) => c.readyState)).toEqual([0]);
  });
});
