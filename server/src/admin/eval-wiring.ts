// Connects the eval command to Claude and Langfuse. It isn't in
// eval-cli.ts, because a test can't import that without starting it.

import { LangfuseClient } from '@langfuse/client';
import type { SpanExporter } from '@opentelemetry/sdk-trace-base';
import { createChatModel } from '../chat-model';
import type { TracingSettings } from '../config-chat';
import { startTracing } from '../tracing';
import type { RunAll } from './eval-command';
import { countTraces, runExperiment } from './eval-langfuse';

/** The real run. `fakes` = for the tests, in place of the network. */
export function createRunAll(
  chatKey: string,
  tracing: TracingSettings,
  fakes: { fetch?: typeof fetch; exporter?: SpanExporter } = {},
): RunAll {
  return async (plan, cases) => {
    // Never `production`, whatever the shell says (D153).
    const environment = 'sdk-experiment';
    const processor = startTracing({ ...tracing, environment }, fakes.exporter);
    const { model, rules, version: promptVersion, set, planted } = plan;
    const chat = createChatModel(chatKey, { model, fetch: fakes.fetch });
    if (!chat) throw new Error('There is no key for Claude');
    const client = new LangfuseClient(tracing);
    // With the time, so that the traces of an older run never count.
    const runName = `${plan.id}_${new Date().toISOString()}`;
    const { results, linked } = await runExperiment(
      client,
      cases,
      // The plan's rules, not chat.rules: a break is only in the plan.
      { llm: chat.llm, rules },
      {
        runName,
        // Langfuse doesn't mask these: no case text here.
        metadata: { set, model, promptVersion, ...(planted && { planted }) },
      },
    );
    return {
      results,
      linked,
      // Called once the score is saved. forceFlush waits for the traces
      // being sent, and rejects if one failed: the count shows that.
      countTraces: async () => {
        await processor.forceFlush().catch(() => undefined);
        return countTraces(client, runName, results.length);
      },
    };
  };
}
