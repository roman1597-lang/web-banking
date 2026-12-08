// Connects the assistant eval's command to Claude, Langfuse and the eval's
// MongoDB (box 95; D153, D180, WB-200). It isn't in assistant-eval-cli.ts,
// because a test can't import that without starting it.

import type { SpanExporter } from '@opentelemetry/sdk-trace-base';
import { type Connection, createConnection } from 'mongoose';
import { createAssistantModel } from '../assistant/model';
import { LEAKY_SETTINGS } from '../assistant/wiring';
import type { TracingSettings } from '../config-chat';
import { startTracing } from '../tracing';
import { type RunAll, runEvery } from './assistant-eval-command';
import { EvalSteps } from './eval-steps';

/** This machine's names: each run makes and drops a database. */
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** The eval's MongoDB: EVAL_MONGODB_URI, a `mongodb://` address whose
 * every host is this machine, so never Atlas. Throws for anything else,
 * without the address (it can hold a password), and for LangChain's
 * logging settings, which would print every prompt (assistant/wiring.ts). */
export function evalMongoUri(env: NodeJS.ProcessEnv): string {
  const leaky = LEAKY_SETTINGS.filter((name) => env[name] !== undefined);
  if (leaky.length > 0) {
    throw new Error(`Unset ${leaky.join(', ')}: LangChain would log every prompt`);
  }
  const uri = env.EVAL_MONGODB_URI ?? '';
  // The hosts sit after the scheme and any user, before the path or the
  // options. A user's `@`, `/` and `?` must be %-encoded in the address,
  // so the last `@` before the first `/` or `?` ends the user.
  const authority = /^mongodb:\/\/([^/?]*)/.exec(uri)?.[1] ?? '';
  const hosts = authority.slice(authority.lastIndexOf('@') + 1).split(',');
  if (!hosts.every((host) => LOOPBACK.has(host.replace(/:\d+$/, '')))) {
    throw new Error(
      'EVAL_MONGODB_URI must be a mongodb:// address on this machine (127.0.0.1, localhost or [::1]). ' +
        'eval/assistant-eval.js starts one',
    );
  }
  return uri;
}

type Fakes = {
  fetch?: typeof fetch;
  exporter?: SpanExporter;
  connect?: (uri: string) => Promise<Connection>;
};

/** The real run: tracing on with the step reader first (D180), Claude on
 * the plan's model, and one connection to the eval's MongoDB, where each
 * run has a database of its own (assistant-eval-bank.ts). `fakes` = for
 * the tests, in place of the network. */
export function createAssistantRunAll(
  chatKey: string,
  tracing: TracingSettings,
  uri: string,
  fakes: Fakes = {},
): RunAll {
  const connect = fakes.connect ?? ((address: string) => createConnection(address).asPromise());
  return async (plan, cases, spend) => {
    const steps = new EvalSteps();
    // Never `production`, whatever the shell says (D153).
    const environment = 'sdk-experiment';
    const processor = startTracing({ ...tracing, environment }, fakes.exporter, steps);
    const model = createAssistantModel(chatKey, { model: plan.model, fetch: fakes.fetch });
    if (!model) throw new Error('There is no key for Claude');
    const connection = await connect(uri);
    try {
      return await runEvery({ connection, model, steps }, plan, cases, spend);
    } finally {
      await connection.close();
      // Waits for the traces being sent; a failed send was logged by name.
      await processor.forceFlush().catch(() => undefined);
    }
  };
}
