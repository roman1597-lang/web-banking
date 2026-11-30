// The MongoDB store's chats (D142) on the in-memory replica set, called
// directly, below HTTP: one chat per owner, saved whole, masked and expired.

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { Connection } from 'mongoose';
import { createMongoStore } from '../src/store/mongo/store';
import type { Exchange, Store } from '../src/store/store';
import { testDatabase } from './mongo';

// In the far future: mongod's TTL monitor runs on the real clock and must
// not delete a test's chat.
const T0 = new Date('2100-01-01T12:00:00.000Z');
const HOUR_MS = 60 * 60 * 1000;
const later = (hours: number) => new Date(T0.getTime() + hours * HOUR_MS);

/** A question and its answer, both marked with `n`. */
function exchange(n: number | string, traceId?: string): Exchange {
  return {
    question: `question ${n}`,
    answer: `answer ${n}`,
    kind: 'answered',
    ...(traceId ? { traceId } : {}),
  };
}

describe('mongo store: chats', () => {
  let connection: Connection;
  let store: Store;

  beforeAll(async () => {
    connection = await testDatabase();
    store = await createMongoStore(connection);
  });

  afterAll(async () => {
    await connection.close();
  });

  it('no chat yet: undefined', async () => {
    expect(await store.getChat('account:new@example.com', T0)).toBeUndefined();
  });

  it('saves a question and its answer; the next ones join them', async () => {
    const owner = 'account:dana@example.com';
    const first = await store.addToChat(owner, exchange(1, 't1'), T0, later(1));
    // The saved answer comes back, so the route can send its id.
    expect(first).toMatchObject({ role: 'assistant', content: 'answer 1' });
    await store.addToChat(owner, exchange(2), later(0.5), later(2));
    const chat = await store.getChat(owner, later(1.5));
    expect(chat?.turns).toEqual([
      { id: expect.any(String), role: 'user', content: 'question 1', at: T0 },
      { ...first, kind: 'answered', traceId: 't1', at: T0 },
      expect.objectContaining({ role: 'user', content: 'question 2' }),
      expect.objectContaining({ role: 'assistant', content: 'answer 2' }),
    ]);
    // Each turn has its own id, and the chat moved its end to the latest.
    expect(new Set(chat?.turns.map((t) => t.id)).size).toBe(4);
    expect(chat?.expiresAt).toEqual(later(2));
  });

  it("another owner's chat stays apart", async () => {
    await store.addToChat('account:a@example.com', exchange('a'), T0, later(1));
    await store.addToChat('visitor:a', exchange('v'), T0, later(1));
    const chat = await store.getChat('visitor:a', T0);
    expect(chat?.turns.map((t) => t.content)).toEqual([
      'question v',
      'answer v',
    ]);
  });

  it('ten messages at once: one chat, no pair split or lost', async () => {
    // 20 rounds: one round can miss a race. Half start from an expired chat,
    // so its removal must never take a chat that was just started.
    for (let round = 0; round < 20; round += 1) {
      const owner = `account:race${round}@example.com`;
      if (round % 2) await store.addToChat(owner, exchange('old'), T0, later(1));
      const saved = await Promise.all(
        Array.from({ length: 10 }, (_, n) =>
          store.addToChat(owner, exchange(n), later(1), later(2)),
        ),
      );
      const turns = (await store.getChat(owner, later(1)))?.turns ?? [];
      // Ten pairs fill the 20 turns exactly: a lost one would show.
      expect(turns.filter((t) => t.role === 'assistant')).toEqual(
        expect.arrayContaining(saved),
      );
      expect(turns).toHaveLength(20);
      // Every even place is a question; its own answer comes right after it.
      for (let i = 0; i < turns.length; i += 2) {
        expect(turns[i + 1]?.content).toBe(
          turns[i]?.content.replace('question', 'answer'),
        );
      }
    }
  });

  it('refuses no owner, or an end that is missing or not after now', async () => {
    // Saved, a chat with no end would never match again, nor be cleaned up.
    const noEnd = undefined as unknown as Date;
    const owner = 'account:end@example.com';
    for (const [who, end] of [
      ['', later(1)],
      [owner, T0],
      [owner, noEnd],
      [owner, new Date(NaN)],
    ] as const) {
      const save = store.addToChat(who, exchange(1), T0, end);
      await expect(save).rejects.toThrow(/addToChat/);
    }
  });

  it('keeps the newest 20 turns', async () => {
    const owner = 'account:long@example.com';
    for (let n = 1; n <= 11; n += 1) {
      await store.addToChat(owner, exchange(n), T0, later(1));
    }
    const turns = (await store.getChat(owner, T0))?.turns ?? [];
    expect(turns).toHaveLength(20);
    expect(turns[0]?.content).toBe('question 2');
    expect(turns[19]?.content).toBe('answer 11');
  });

  it('an expired chat is gone before cleanup; the next is new', async () => {
    const owner = 'visitor:expired';
    await store.addToChat(owner, exchange('old'), T0, later(1));
    const old = await store.getChat(owner, new Date(later(1).getTime() - 1));
    expect(old?.turns).toHaveLength(2);
    // At its end exactly it is over, though the document is still there.
    expect(await store.getChat(owner, later(1))).toBeUndefined();
    await store.addToChat(owner, exchange('new'), later(1), later(2));
    const chat = await store.getChat(owner, later(1));
    expect(chat?.turns.map((t) => t.content)).toEqual([
      'question new',
      'answer new',
    ]);
    expect(chat?.threadId).not.toBe(old?.threadId);
  });

  it('an earlier end never shortens the chat', async () => {
    // Two messages at once: the older one, with the earlier end, saves last.
    const owner = 'account:ends@example.com';
    await store.addToChat(owner, exchange(2), later(0.1), later(2));
    await store.addToChat(owner, exchange(1), T0, later(1));
    expect((await store.getChat(owner, T0))?.expiresAt).toEqual(later(2));
  });

  it('marks a refused question and its answer, and no other (D147)', async () => {
    const owner = 'account:refused@example.com';
    const refused = { ...exchange(1), refused: true as const };
    await store.addToChat(owner, refused, T0, later(1));
    await store.addToChat(owner, exchange(2), T0, later(1));
    const turns = (await store.getChat(owner, T0))?.turns ?? [];
    expect(turns.map((t) => [t.content, t.refused])).toEqual([
      ['question 1', true],
      ['answer 1', true],
      ['question 2', undefined],
      ['answer 2', undefined],
    ]);
  });

  it('saves the question and the answer masked', async () => {
    const owner = 'account:mask@example.com';
    const saved = await store.addToChat(
      owner,
      {
        question: 'Is 482913 for dana@example.com valid?',
        answer: 'I cannot check 482913.',
        kind: 'unknown',
      },
      T0,
      later(1),
    );
    expect(saved.content).toBe('I cannot check [code].');
    const raw = await connection.collection('chats').findOne({ owner });
    // Without `owner`, which holds an account's email on purpose.
    expect(JSON.stringify(raw?.turns)).not.toMatch(/482913|dana@/);
    expect(raw?.turns[0].content).toBe('Is [code] for [email] valid?');
  });
});
