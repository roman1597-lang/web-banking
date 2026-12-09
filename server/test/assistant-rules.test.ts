// The assistant's prompt (phase 9, D187): it carries the help bot's facts,
// so a logged-in user keeps the answers a visitor gets, and one more fact
// of its own: its checkpoint keeps the newest steps as typed. That fact is
// proved here on a real saver, so a change that masks the checkpoint fails
// this test until the fact changes too (WB-206). How well Claude follows
// the rules is the eval's job; no test calls a real model.
import { beforeAll, describe, expect, it } from '@jest/globals';
import { AIMessage } from '@langchain/core/messages';
import { Binary } from 'mongodb';
import { ASSISTANT_RULES } from '../src/assistant/rules';
import { chatRules, facts } from '../src/chat-rules';
import * as limits from '../src/limits';
import { CHECKPOINT_COLLECTIONS } from '../src/store/mongo/checkpointers';
import { chatOf, connection, openAsk, setUp } from './assistant-ask-helpers';
import { ScriptedModel } from './scripted-model';

beforeAll(async () => {
  await openAsk();
});

describe("the assistant's facts", () => {
  it("are the help bot's facts, from the same limits", () => {
    const known = facts(limits);
    expect(ASSISTANT_RULES).toContain(known);
    expect(chatRules()).toContain(known);
  });

  it('say that its own copy keeps what was typed', () => {
    expect(ASSISTANT_RULES).toContain('as they were typed, emails and numbers included');
  });
});

/** Every text in a thread's saved documents, binary fields read as UTF-8. */
async function savedText(threadId: string): Promise<string> {
  const { checkpoints, writes } = CHECKPOINT_COLLECTIONS.account;
  const docs = await Promise.all(
    [checkpoints, writes].map((name) =>
      connection.collection(name).find({ thread_id: threadId }).toArray(),
    ),
  );
  const read = (value: unknown): string =>
    value instanceof Binary ? Buffer.from(value.buffer).toString('utf8') : JSON.stringify(value);
  return docs.flat().flatMap((doc) => Object.values(doc).map(read)).join('\n');
}

describe('the fact it states', () => {
  it('the saved chat hides an email; the checkpoint keeps it as typed', async () => {
    const said = 'Is lea.private@example.com right? My code was 123456.';
    const reply = new AIMessage(JSON.stringify({ kind: 'answered', answer: 'ok' }));
    const { ask } = await setUp('typed@example.com', new ScriptedModel([reply]));
    expect(await ask(said)).toMatchObject({ kind: 'answered' });

    const chat = await chatOf('typed@example.com');
    const shown = JSON.stringify(chat?.turns);
    expect(shown).not.toContain('lea.private@example.com');
    expect(shown).not.toContain('123456');

    const kept = await savedText(String(chat?.threadId));
    expect(kept).toContain('lea.private@example.com');
    expect(kept).toContain('123456');
  });
});
