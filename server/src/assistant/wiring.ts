// The assistant as the server builds it (phase 9; D168, D177): Claude
// through ChatAnthropic, the bank's own tools and payer, and one graph
// per checkpointer. It is off, and POST /chat keeps the FAQ bot, with no
// key, with no checkpoints, or while LangChain's own logging or tracing
// is switched on: LangChain would print or send every prompt and tool
// result (#281's review).

import type { Deps } from '../app';
import type { Checkpointers } from '../store/mongo/checkpointers';
import { bankPaid, bankPay, bankReceiver } from './bank';
import { RUN_MS } from './budget';
import { processLocks } from './busy';
import { type AssistantParts, buildAssistantGraph } from './graph';
import { createAssistantModel } from './model';
import { ASSISTANT_RULES } from './rules';
import type { Assistant } from './run';
import { accountTools, bankAccount } from './tools';

/** LangChain's settings that log or send a run's whole content: the
 * verbose log, and the four names `isTracingEnabled` reads in
 * @langchain/core 1.5 (`dist/utils/callbacks.js`). */
export const LEAKY_SETTINGS = ['LANGCHAIN_VERBOSE', 'LANGCHAIN_TRACING_V2', 'LANGSMITH_TRACING',
  'LANGSMITH_TRACING_V2', 'LANGCHAIN_TRACING'];

/** The assistant, or undefined when it is off. No key and no checkpoints
 * have their own start-up lines (config.ts, checkpointers.ts); a leaky
 * setting gets one here. */
export function createAssistant(
  deps: Pick<Deps, 'store' | 'clock' | 'notifier'>,
  chatKey: string | undefined,
  checkpointers: Checkpointers | undefined,
  env: NodeJS.ProcessEnv,
  warn: (line: string) => void = console.warn,
): Assistant | undefined {
  // Set at all, whatever the value: the names only, never the values.
  const leaky = LEAKY_SETTINGS.filter((name) => env[name] !== undefined);
  if (leaky.length > 0) {
    warn(`The assistant is off: ${leaky.join(', ')} would log every prompt`);
    return undefined;
  }
  const model = createAssistantModel(chatKey);
  if (!model || !checkpointers) return undefined;
  return assistantOn(deps, model, checkpointers);
}

/** The assistant on the bank's own tools and payer, with `model` as
 * Claude: the server's ChatAnthropic, or a test's scripted model. */
export function assistantOn(
  deps: Pick<Deps, 'store' | 'clock' | 'notifier'>,
  model: AssistantParts['model'],
  checkpointers: Checkpointers,
): Assistant {
  const paid = bankPaid(deps);
  const now = () => deps.clock.now();
  const transfer = { pay: bankPay(deps), paid, receiver: bankReceiver(deps), now };
  const tools = accountTools(bankAccount(deps));
  const system = ASSISTANT_RULES;
  const graph = (checkpointer: Checkpointers['account']) =>
    buildAssistantGraph({ model, checkpointer, tools, system, transfer });
  const { account, demo } = checkpointers;
  const graphs = { account: graph(account), demo: graph(demo) };
  const keepLatest = (threadId: string, isDemo: boolean) =>
    (isDemo ? demo : account).keepLatest(threadId);
  return { graphs, locks: processLocks(), paid, keepLatest, runMs: RUN_MS };
}
