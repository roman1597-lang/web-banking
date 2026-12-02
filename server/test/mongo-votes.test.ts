// The MongoDB store's votes (D145, D160) on the in-memory replica set,
// called directly, below HTTP: a vote is kept on its answer, in the owner's
// own chat only, and keeps the time of the first vote.

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { Connection } from 'mongoose';
import { createMongoStore } from '../src/store/mongo/store';
import type { ChatTurn, Store } from '../src/store/store';
import { testDatabase } from './mongo';

// Far in the future, as in mongo-chats.test.ts: the TTL monitor runs on
// the real clock.
const T0 = new Date('2100-01-01T12:00:00.000Z');
const HOUR_MS = 60 * 60 * 1000;
const later = (hours: number) => new Date(T0.getTime() + hours * HOUR_MS);

describe('mongo store: votes', () => {
  let connection: Connection;
  let store: Store;

  beforeAll(async () => {
    connection = await testDatabase();
    store = await createMongoStore(connection);
  });

  afterAll(async () => {
    await connection.close();
  });

  /** Saves one exchange for `owner` and returns its saved answer. */
  function answer(owner: string, traceId?: string): Promise<ChatTurn> {
    const exchange = { question: 'q', answer: 'a', kind: 'answered' as const };
    return store.addToChat(
      owner,
      traceId ? { ...exchange, traceId } : exchange,
      T0,
      later(24),
    );
  }

  it('saves a vote; a change keeps the first time', async () => {
    const owner = 'account:vote@example.com';
    const { id } = await answer(owner, 'trace-1');
    expect(await store.setVote(owner, id, 'up', later(1))).toEqual({
      traceId: 'trace-1',
      firstAt: later(1),
    });
    // Langfuse overwrites a score only with the same id and timestamp
    // (D160), so a changed vote must give back the first time.
    expect(await store.setVote(owner, id, 'down', later(2))).toEqual({
      traceId: 'trace-1',
      firstAt: later(1),
    });
    const turn = (await store.getChat(owner, later(3)))?.turns[1];
    expect(turn?.vote).toEqual({ value: 'down', firstAt: later(1) });
  });

  it("only in the caller's own chat: another owner's answer takes no vote", async () => {
    const { id } = await answer('account:a@example.com', 'trace-a');
    expect(
      await store.setVote('account:b@example.com', id, 'up', later(1)),
    ).toBeUndefined();
    const turn = (await store.getChat('account:a@example.com', later(1)))
      ?.turns[1];
    expect(turn?.vote).toBeUndefined();
  });

  it('no vote on a question, an answer with no trace, or an unknown id', async () => {
    const owner = 'account:none@example.com';
    await answer(owner, 'trace-n');
    const untraced = await answer(owner);
    const question = (await store.getChat(owner, T0))?.turns[0];
    for (const id of [question?.id ?? '', untraced.id, 'no-such-id']) {
      expect(await store.setVote(owner, id, 'up', later(1))).toBeUndefined();
    }
    const turns = (await store.getChat(owner, later(1)))?.turns ?? [];
    expect(turns.every((t) => t.vote === undefined)).toBe(true);
  });

  it('no vote once the chat has ended (TTL cleanup runs late)', async () => {
    const owner = 'account:ended@example.com';
    const { id } = await answer(owner, 'trace-e');
    expect(await store.setVote(owner, id, 'up', later(24))).toBeUndefined();
  });
});
