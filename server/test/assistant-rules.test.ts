// The assistant's prompt (phase 9, D187): it carries the help bot's facts,
// so a logged-in user keeps the answers a visitor gets, and facts of its
// own: its checkpoint keeps the whole thread as typed, for its saver's
// lifetime. Those are proved here on the real savers, so a change that
// masks or trims the checkpoint, or moves a lifetime, fails this test
// until the fact changes too (WB-206). How well Claude follows the rules
// is the eval's job; no test calls a real model.
import { beforeAll, describe, expect, it } from '@jest/globals';
import { AIMessage } from '@langchain/core/messages';
import { Binary } from 'mongodb';
import { ASSISTANT_RULES } from '../src/assistant/rules';
import { facts } from '../src/chat-rules';
import * as limits from '../src/limits';
import { CHECKPOINT_COLLECTIONS } from '../src/store/mongo/checkpointers';
import { chatOf, connection, openAsk, savers, setUp } from './assistant-ask-helpers';
import { ScriptedModel } from './scripted-model';

beforeAll(async () => {
  await openAsk();
});

describe("the assistant's facts", () => {
  it("hold the help bot's facts, from the same limits", () => {
    expect(ASSISTANT_RULES).toContain(facts(limits));
  });

  it("state each saver's lifetime, as its TTL index sets it", async () => {
    expect(ASSISTANT_RULES).toContain('every step of the chat as it was typed');
    const stated = [
      ['account', limits.CHAT_LIFETIME_MS, `${limits.CHAT_LIFETIME_MS / 86_400_000} days after`],
      ['demo', limits.DEMO_LIFETIME_MS, `${limits.DEMO_LIFETIME_MS / 3_600_000} hours after`],
    ] as const;
    expect(savers).toBeDefined();
    for (const [kind, ms, words] of stated) {
      expect(ASSISTANT_RULES).toContain(words);
      const indexes = await connection.collection(CHECKPOINT_COLLECTIONS[kind].checkpoints).indexes();
      const ttl = indexes.filter((index) => index.expireAfterSeconds !== undefined);
      expect(ttl.map((index) => index.expireAfterSeconds)).toEqual([ms / 1000]);
    }
  });
});

/** The thread's latest checkpoint, its binary fields read as UTF-8. */
async function checkpointText(threadId: string): Promise<string> {
  const { checkpoints } = CHECKPOINT_COLLECTIONS.account;
  const docs = await connection.collection(checkpoints).find({ thread_id: threadId }).toArray();
  expect(docs).toHaveLength(1); // D179: only the latest stays
  const read = (value: unknown): string =>
    value instanceof Binary ? Buffer.from(value.buffer).toString('utf8') : JSON.stringify(value);
  return Object.values(docs[0] ?? {}).map(read).join('\n');
}

describe('the fact it states', () => {
  it('the saved chat hides an email; the checkpoint keeps every step as typed', async () => {
    const first = 'Is lea.private@example.com right? My code was 123456.';
    const reply = (n: number) => new AIMessage(JSON.stringify({ kind: 'answered', answer: `ok ${n}` }));
    const { ask } = await setUp('typed@example.com', new ScriptedModel([reply(1), reply(2)]));
    expect(await ask(first)).toMatchObject({ kind: 'answered' });
    expect(await ask('And now?')).toMatchObject({ kind: 'answered' });

    const chat = await chatOf('typed@example.com');
    const shown = JSON.stringify(chat?.turns);
    expect(shown).toContain('And now?');
    expect(shown).not.toContain('lea.private@example.com');
    expect(shown).not.toContain('123456');

    // The first message, a run later, still in the one checkpoint.
    const kept = await checkpointText(String(chat?.threadId));
    expect(kept).toContain('lea.private@example.com');
    expect(kept).toContain('123456');
  });
});
