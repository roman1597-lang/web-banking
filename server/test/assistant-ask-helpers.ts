// What the assistant's POST /chat tests share (phase 9): the real store
// and savers on the in-memory MongoDB (D100), the bank's tools and payer,
// and a scripted model in Claude's place.
import type { BaseMessage } from '@langchain/core/messages';
import type { Connection } from 'mongoose';
import { type Assistant, askAssistant } from '../src/assistant/run';
import { assistantOn } from '../src/assistant/wiring';
import { accountAsker } from '../src/services/chat';
import { createChatLimits } from '../src/services/chat-caps';
import { type Checkpointers, openCheckpointers } from '../src/store/mongo/checkpointers';
import { newVersion, type Store } from '../src/store/store';
import { FakeClock } from './helpers';
import { fileStore } from './mongo';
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
