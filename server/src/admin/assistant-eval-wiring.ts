// Connects the assistant eval's command to Claude, Langfuse and the eval's
// MongoDB (box 95; D153, D180, D183). It isn't in assistant-eval-cli.ts,
// because a test can't import that without starting it.

import type { SpanExporter } from '@opentelemetry/sdk-trace-base';
import { type ConnectOptions, type Connection, createConnection } from 'mongoose';
import { createAssistantModel } from '../assistant/model';
import { LEAKY_SETTINGS } from '../assistant/wiring';
import type { TracingSettings } from '../config-chat';
import { startTracing } from '../tracing';
import { type RunAll, runEvery } from './assistant-eval-command';
import { EvalSteps } from './eval-steps';

/** This machine's names: each run makes and drops a database. */
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
/** The only option the address may hold, the in-memory set's own. Another
 * could send the connection elsewhere (`proxyHost`). The driver reads
 * option names in any case. */
const OPTIONS = new Set(['replicaset']);

/** `uri` if it is a `mongodb://` address of one host, this machine, so
 * never Atlas; one, as a direct connection takes no more. Throws for anything else, without the address (it can
 * hold a password). Known limit: a tunnel from a local port to another
 * machine looks local. */
export function checkEvalUri(uri: string): string {
  // The hosts sit after the scheme and any user, before the path or the
  // options. A user's `@`, `/` and `?` must be %-encoded in the address,
  // so the last `@` before the first `/` or `?` ends the user.
  const [, authority = '', query = ''] = /^mongodb:\/\/([^/?]*)[^?]*\??(.*)$/.exec(uri) ?? [];
  const [host = '', ...others] = authority.slice(authority.lastIndexOf('@') + 1).split(',');
  const local = others.length === 0 && LOOPBACK.has(host.replace(/:\d+$/, ''));
  const keys = [...new URLSearchParams(query).keys()];
  if (!local || !keys.every((key) => OPTIONS.has(key.toLowerCase()))) {
    throw new Error(
      'EVAL_MONGODB_URI must be a mongodb:// address of one host on this machine (127.0.0.1, localhost or [::1]), ' +
        'with no option but replicaSet. eval/assistant-eval.js starts one',
    );
  }
  return uri;
}

/** The eval's MongoDB from the environment (EVAL_MONGODB_URI, checked).
 * Throws too for LangChain's logging settings, which would print every
 * prompt (assistant/wiring.ts). */
export function evalMongoUri(env: NodeJS.ProcessEnv): string {
  const leaky = LEAKY_SETTINGS.filter((name) => env[name] !== undefined);
  if (leaky.length > 0) {
    throw new Error(`Unset ${leaky.join(', ')}: LangChain would log every prompt`);
  }
  return checkEvalUri(env.EVAL_MONGODB_URI ?? '');
}

/** One connection to the eval's MongoDB, to its address only: with
 * replica-set discovery the driver would add the hosts the server names,
 * which the check never saw. */
export function connectEval(uri: string, options: ConnectOptions = {}): Promise<Connection> {
  try {
    return createConnection(checkEvalUri(uri), { ...options, directConnection: true }).asPromise();
  } catch (err) {
    return Promise.reject(err);
  }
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
  const address = checkEvalUri(uri); // here too: no address unchecked
  const connect = fakes.connect ?? connectEval;
  return async (plan, cases, spend) => {
    const steps = new EvalSteps();
    // Never `production`, whatever the shell says (D153).
    const environment = 'sdk-experiment';
    const processor = startTracing({ ...tracing, environment }, fakes.exporter, steps);
    const model = createAssistantModel(chatKey, { model: plan.model, fetch: fakes.fetch });
    if (!model) throw new Error('There is no key for Claude');
    const connection = await connect(address);
    try {
      return await runEvery({ connection, model, steps }, plan, cases, spend);
    } finally {
      // A failed close must not lose the paid results, nor the traces.
      await connection.close().catch((err: unknown) => {
        console.error(`Eval: the database didn't close: ${err instanceof Error ? err.name : 'unknown error'}`);
      });
      // Waits for the traces being sent; a failed send was logged by name.
      await processor.forceFlush().catch(() => undefined);
    }
  };
}
