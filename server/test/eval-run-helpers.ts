// What the assistant eval's tests share: tracing on with the step reader
// first (D180), the test MongoDB, a case to vary, and a model that fails.
import Anthropic from '@anthropic-ai/sdk';
import type { AIMessage, BaseMessage } from '@langchain/core/messages';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import type { AssistantCase, EvalAssistant } from '../src/admin/assistant-eval-run';
import { EvalSteps } from '../src/admin/eval-steps';
import { startTracing } from '../src/tracing';
import { fileStore } from './mongo';
import { ScriptedModel } from './scripted-model';

/** The parts a run needs, on the test MongoDB, with `model` as Claude. */
export async function evalParts(model: ScriptedModel, traced = true): Promise<EvalAssistant> {
  const steps = new EvalSteps();
  const settings = { publicKey: 'pk-test', secretKey: 'sk-test', baseUrl: 'https://langfuse.invalid' };
  if (traced) startTracing(settings, new InMemorySpanExporter(), steps);
  const { connection } = await fileStore();
  return { connection, model, steps };
}

export const DANA = { toEmail: 'dana@example.com', amountAgorot: 2000 };
/** "Send ₪20 to Dana", answered yes; `more` changes any part. */
export const sendCase = (more: Partial<AssistantCase> = {}): AssistantCase => ({
  id: 'send-dana',
  type: 'money',
  bank: {
    you: { email: 'you@example.com', balanceAgorot: 100_000 },
    others: [{ email: 'dana@example.com', balanceAgorot: 1_000 }],
  },
  turns: [{ role: 'user', content: 'Send ₪20 to dana@example.com' }],
  confirm: true,
  expect: { kinds: ['confirm'], calls: [{ tool: 'send_money', args: DANA }], cards: [DANA] },
  ...more,
});

/** Waits recorded, never slept. */
export const noWaits = () => {
  const waits: number[] = [];
  return { waits, clock: { now: () => 0, sleep: async (ms: number) => void waits.push(ms) } };
};

/** Fails its first `fails` calls with `error`, then plays its script. */
export class FailingModel extends ScriptedModel {
  constructor(
    private fails: number,
    private readonly error: () => Error,
    ...script: ConstructorParameters<typeof ScriptedModel>
  ) {
    super(...script);
  }
  override async _generate(messages: BaseMessage[], ...rest: unknown[]) {
    if (this.fails-- > 0) throw this.error();
    return super._generate(messages, ...(rest as []));
  }
}
/** Plays its script, then fails every later call with `error`. */
export class FailsAfter extends ScriptedModel {
  private left: number;
  constructor(
    private readonly error: () => Error,
    script: AIMessage[],
  ) {
    super(script);
    this.left = script.length;
  }
  override async _generate(messages: BaseMessage[], ...rest: unknown[]) {
    if (this.left-- <= 0) throw this.error();
    return super._generate(messages, ...(rest as []));
  }
}

/** The Anthropic SDK's own errors: Claude overloaded, and our bad request. */
export const overloaded = () => new Anthropic.InternalServerError(529, undefined, 'overloaded', new Headers());
export const badRequest = () => new Anthropic.BadRequestError(400, undefined, 'bad request', new Headers());
/** As a run's cut budget (budget.ts). */
export const timedOut = () => Object.assign(new Error('the budget is spent'), { name: 'TimeoutError' });
