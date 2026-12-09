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
    expect(ASSISTANT_RULES).toContain('every message it answered as it was typed');
    const stated = [
      ['account', limits.CHAT_LIFETIME_MS, `${limits.CHAT_LIFETIME_MS / 86_400_000} days after`],
      ['demo', limits.DEMO_LIFETIME_MS, `${limits.DEMO_LIFETIME_MS / 3_600_000} hours after`],
    ] as const;
    expect(savers).toBeDefined();
    for (const [kind, ms, words] of stated) {
      expect(ASSISTANT_RULES).toContain(words);
      for (const name of Object.values(CHECKPOINT_COLLECTIONS[kind])) {
        const indexes = await connection.collection(name).indexes();
        const ttl = indexes.filter((index) => index.expireAfterSeconds !== undefined);
        expect(ttl.map((index) => index.expireAfterSeconds)).toEqual([ms / 1000]);
      }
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
  it('the saved chat hides an email; the checkpoint keeps every message as typed', async () => {
    const first = 'Is lea.private@example.com right? My code was 123456.';
    // More turns than the model is sent (context.ts), so a checkpoint
    // trimmed to that window would lose the first one.
    const more = Array.from({ length: limits.CHAT_TURNS_SENT }, (_, n) => `And now ${n}?`);
    const reply = (n: number) => new AIMessage(JSON.stringify({ kind: 'answered', answer: `ok ${n}` }));
    const replies = [first, ...more].map((_, n) => reply(n));
    const { ask } = await setUp('typed@example.com', new ScriptedModel(replies));
    for (const question of [first, ...more]) {
      expect(await ask(question)).toMatchObject({ kind: 'answered' });
    }

    const chat = await chatOf('typed@example.com');
    const shown = JSON.stringify(chat?.turns);
    expect(shown).toContain(more.at(-1));
    expect(shown).not.toContain('lea.private@example.com');
    expect(shown).not.toContain('123456');

    // The first message, several runs later, still in the one checkpoint.
    const kept = await checkpointText(String(chat?.threadId));
    expect(kept).toContain('lea.private@example.com');
    expect(kept).toContain('123456');
  });
});
