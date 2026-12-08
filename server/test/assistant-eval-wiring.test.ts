// The assistant eval's connection to Claude, Langfuse and its MongoDB
// (box 95, D153, D181, WB-200). The Claude SDK is real; its `fetch` is
// fake, and the database is the test's in-memory one.
import * as fs from 'node:fs';
import os = require('node:os');
import { join } from 'node:path';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import type { ExportResult } from '@opentelemetry/core';
import type { ReadableSpan } from '@opentelemetry/sdk-trace-base';
import type { Connection } from 'mongoose';
import { DEFAULT_BANK } from '../src/admin/assistant-eval-cases';
import type { AssistantCase } from '../src/admin/assistant-eval-run';
import { dollarsOf, openSpend, type Spend } from '../src/admin/assistant-eval-spend';
import { planAssistantEval } from '../src/admin/assistant-eval-suite';
import { createAssistantRunAll } from '../src/admin/assistant-eval-wiring';
import { claudeMessage, fakeClaude } from './claude-helpers';
import { fileStore, reopen } from './mongo';

const KEY = ['sk', 'ant', 'test-only'].join('-');
const TRACING = { publicKey: 'pk-test', secretKey: 'sk-test', baseUrl: 'https://langfuse.invalid' };
const LOCAL = 'mongodb://127.0.0.1:27017/';

afterEach(() => {
  setLangfuseTracerProvider(null); // tracing off again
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
  const asked: string[] = [];
  const connect = async (uri: string) => {
    asked.push(uri);
    const { connection } = await fileStore();
    const own = await reopen(connection);
    opened.push(own);
    return own;
  };
  const runAll = createAssistantRunAll(KEY, TRACING, LOCAL, { fetch: fake.fetch, exporter, connect });
  // A cap over one Sonnet run's worst case ($5.76), to run another model.
  const spend = openSpend(fs.mkdtempSync(join(os.tmpdir(), 'spend-')), 100);
  return { fake, exporter, opened, asked, runAll, spend };
}

describe('the run', () => {
  it("runs each case on the plan's model, spends what its calls used, and closes its connection", async () => {
    const { fake, exporter, opened, asked, runAll, spend } = setUp();
    const plan = planAssistantEval(['cases', '--model', 'claude-sonnet-5-5']); // not the default
    const done = await runAll(plan, [hours], spend);
    spend.close();
    expect(done.stopped).toBeUndefined();
    expect(done.results).toHaveLength(3);
    for (const result of done.results) expect(result).toMatchObject({ outcome: 'reply', failed: [] });
    expect(fake.calls).toHaveLength(3);
    for (const { body } of fake.calls) expect(body).toMatchObject({ model: plan.model });
    expect(spend.dollars).toBeCloseTo(3 * dollarsOf(plan.model, { inputTokens: 1230, outputTokens: 40 }), 9);
    expect(asked).toEqual([LOCAL]);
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

  it("keeps the run's results when the database won't close", async () => {
    const fake = fakeClaude(claudeMessage(JSON.stringify({ kind: 'answered', answer: 'We open at 7.' })));
    const closes: (() => Promise<void>)[] = [];
    const connect = async () => {
      const own = await reopen((await fileStore()).connection);
      closes.push(own.close.bind(own)); // the real close, run after
      own.close = async () => {
        throw new Error('the close broke');
      };
      return own;
    };
    const runAll = createAssistantRunAll(KEY, TRACING, LOCAL, { fetch: fake.fetch, connect });
    const spend = openSpend(fs.mkdtempSync(join(os.tmpdir(), 'spend-')));
    const silence = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await runAll(planAssistantEval(['cases']), [hours], spend)).results).toHaveLength(3);
    spend.close();
    for (const close of closes) await close();
    expect(silence).toHaveBeenCalledWith(expect.stringMatching(/didn't close: Error$/));
    silence.mockRestore();
  });

  it('waits for the traces being sent before it returns', async () => {
    let started = 0;
    let done = 0;
    const slow = {
      export(_spans: ReadableSpan[], callback: (result: ExportResult) => void) {
        started += 1;
        // Longer than the connection's close, which runs before the flush.
        setTimeout(() => ((done += 1), callback({ code: 0 })), 1_000);
      },
      shutdown: async () => undefined,
    };
    const fake = fakeClaude(claudeMessage(JSON.stringify({ kind: 'answered', answer: 'We open at 7.' })));
    const connect = async () => reopen((await fileStore()).connection);
    const runAll = createAssistantRunAll(KEY, TRACING, LOCAL, { fetch: fake.fetch, exporter: slow, connect });
    const spend = openSpend(fs.mkdtempSync(join(os.tmpdir(), 'spend-')));
    await runAll(planAssistantEval(['cases']), [hours], spend);
    spend.close();
    expect(started).toBeGreaterThan(0);
    expect(done).toBe(started);
  });

  it('checks the address itself, before any connection', () => {
    const connect = jest.fn<(uri: string) => Promise<Connection>>();
    const make = () => createAssistantRunAll(KEY, TRACING, 'mongodb://db.example.com:27017', { connect });
    expect(make).toThrow(/EVAL_MONGODB_URI/);
    expect(connect).not.toHaveBeenCalled();
  });
});
