// What the assistant's POST /chat tests share (phase 9): the real store
// and savers on the in-memory MongoDB (D100), the bank's tools and payer,
// and a scripted model in Claude's place.
import { afterEach, beforeEach, expect, jest } from '@jest/globals';
import type { BaseMessage } from '@langchain/core/messages';
import type { Connection } from 'mongoose';
import type { AIMessage } from '@langchain/core/messages';
import { answerCard } from '../src/assistant/confirm';
import { type Assistant, askAssistant } from '../src/assistant/run';
import { assistantOn } from '../src/assistant/wiring';
import { accountAsker } from '../src/services/chat';
import { createChatLimits } from '../src/services/chat-caps';
import { type Checkpointers, openCheckpointers } from '../src/store/mongo/checkpointers';
import { newVersion, type Store } from '../src/store/store';
import { FakeClock } from './helpers';
import { fileStore } from './mongo';
import { ANSWER, sendCall } from './assistant-transfer-helpers';
import { ScriptedModel } from './scripted-model';

export const clock = new FakeClock();
const notifier = { transferReceived: () => undefined };
export let store: Store;
export let savers: Checkpointers;
export let connection: Connection;
/** Run it in `beforeAll`. */
export async function openAsk() {
  const file = await fileStore();
  ({ store, connection } = file);
  const opened = await openCheckpointers(connection);
  if (!opened) throw new Error('no savers');
  savers = opened;
}

/** A model whose calls wait until `open` is called. */
export class GatedModel extends ScriptedModel {
  open!: () => void;
  private readonly gate = new Promise<void>((go) => (this.open = go));
  override async _generate(messages: BaseMessage[]) {
    await this.gate;
    return super._generate(messages);
  }
}

export async function addAccount(email: string, balanceAgorot: number) {
  const account = { email, verified: true, balanceAgorot, phone: '0501234567' };
  await store.swapAccount(email, undefined, { ...account, version: newVersion() });
}
export const chatOf = (email: string) => store.getChat(`account:${email}`, clock.now());

/** `email`'s account with ₪1,000 and the assistant, Claude played by
 * `model`; `ask` is one message from `email`, `askWith` the same through
 * another assistant. */
export async function setUp(email: string, model: ScriptedModel) {
  await addAccount(email, 100_000);
  const assistant: Assistant = assistantOn({ store, clock, notifier }, model, savers);
  const asker = await accountAsker({ store, clock }, createChatLimits(store), email);
  const askWith = (other: Assistant, text: string) =>
    askAssistant({ store }, other, asker, email, text);
  const ask = (text: string) => askWith(assistant, text);
  return { assistant, asker, ask, askWith };
}

/** Claude's request to send ₪10.50 to dov@example.com (add his account). */
export const card = sendCall({ toEmail: 'dov@example.com', amountAgorot: 1050 });

/** `email` (₪1,000) asks to send Dov ₪10.50 and gets the card; Claude
 * then plays `after`. `answer` is a confirmation of that card. */
export async function carded(email: string, after: AIMessage[] = [ANSWER], model?: ScriptedModel) {
  const parts = await setUp(email, model ?? new ScriptedModel([card, ...after]));
  const shown = await parts.ask('Send ₪10.50 to Dov.');
  const id = String(shown.confirmation?.confirmationId);
  const answer = (confirm: boolean, confirmationId = id) =>
    answerCard({ store }, parts.assistant, parts.asker, email, { confirmationId, confirm });
  return { ...parts, answer };
}

/** An expected log line: "Assistant: <what happened>", then at most the
 * error's name, never its message, which can hold what was sent. */
export const NAME_ONLY = /^Assistant: [a-z ]+(: (Error|TypeError|TimeoutError|AbortError|ApiError|InternalServerError|BadRequestError|GraphRecursionError|MongoServerError|MongoNetworkError))?$/;

/** Silences console.error in each test of the file (his pick, WB-193).
 * A test reads its lines with `logged()`, which checks each against
 * NAME_ONLY and clears them; a line no test read fails that test. Every
 * argument is kept, so a message passed second is seen too (#301's
 * review). */
export function quietErrors() {
  let lines: string[] = [];
  beforeEach(() => {
    lines = [];
    jest.spyOn(console, 'error').mockImplementation((...args) => void lines.push(args.map(String).join(' ')));
  });
  afterEach(() => {
    try {
      expect(lines).toEqual([]); // every line was read and checked
    } finally {
      jest.restoreAllMocks();
    }
  });
  return () => {
    const read = lines;
    lines = [];
    for (const line of read) expect(line).toMatch(NAME_ONLY);
    return read;
  };
}
