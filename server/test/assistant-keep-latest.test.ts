// The checkpoints stay small (phase 9; D179, box 92): LangGraph saves a
// whole copy of the state after each step, so a thread grew with the
// square of its length (261 KB after 10 messages). After each run, inside
// the thread's lock (D174), the older checkpoints and their writes go;
// the latest stays with its pending writes, which a waiting card and a
// failed run's repair read (#297). Setup: assistant-ask-helpers.ts.
import { afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { AIMessage, type BaseMessage, HumanMessage } from '@langchain/core/messages';
import { processLocks } from '../src/assistant/busy';
import { onThread } from '../src/assistant/run';
import { CHECKPOINT_COLLECTIONS } from '../src/store/mongo/checkpointers';
import { addAccount, carded, chatOf, connection, openAsk, savers, setUp, store } from './assistant-ask-helpers';
import { on } from './assistant-transfer-helpers';
import { ScriptedModel, toolCall } from './scripted-model';

beforeAll(async () => {
  await openAsk();
  await addAccount('dov@example.com', 0);
});
afterEach(() => {
  jest.restoreAllMocks();
});

/** A fresh reply each time: LangGraph files a message by its id. */
const reply = (n: number) => new AIMessage(JSON.stringify({ kind: 'answered', answer: `ok ${n}` }));

/** The raw documents of `threadId` in the accounts' two collections. */
async function saved(threadId: string) {
  const { checkpoints, writes } = CHECKPOINT_COLLECTIONS.account;
  const find = (name: string) =>
    connection.collection(name).find({ thread_id: threadId }).toArray();
  return { checkpoints: await find(checkpoints), writes: await find(writes) };
}
const threadOf = async (email: string) => String((await chatOf(email))?.threadId);

describe('after each run', () => {
  it('one thread keeps one checkpoint after several messages, and its memory', async () => {
    const script = [reply(1), toolCall('get_balance'), reply(2), reply(3)];
    const { assistant, ask } = await setUp('ivy@example.com', new ScriptedModel(script));
    for (const question of ['Hi.', 'My balance?', 'Thanks.']) {
      expect(await ask(question)).toMatchObject({ kind: 'answered' });
      const { checkpoints, writes } = await saved(await threadOf('ivy@example.com'));
      expect(checkpoints).toHaveLength(1);
      // Any write left belongs to the checkpoint that stayed.
      const kept = checkpoints[0]?.checkpoint_id;
      expect(writes.every((w) => w.checkpoint_id === kept)).toBe(true);
    }
    // The one checkpoint left still holds every turn, in order.
    const thread = on(await threadOf('ivy@example.com'), 'ivy@example.com');
    const { messages } = (await assistant.graphs.account.getState(thread)).values;
    const human = (m: BaseMessage) => m.getType() === 'human';
    const asked = messages.filter(human).map((m: BaseMessage) => m.text);
    expect(asked).toEqual(['Hi.', 'My balance?', 'Thanks.']);
  });

  it("pins the saver's fields: the document kept is the one LangGraph reads", async () => {
    // A waiting card leaves a pending write: its pause.
    const { assistant } = await carded('pia@example.com');
    const threadId = await threadOf('pia@example.com');
    const { checkpoints, writes } = await saved(threadId);
    const state = await assistant.graphs.account.getState(on(threadId, 'pia@example.com'));
    const id = state.config.configurable?.checkpoint_id;
    expect(checkpoints).toEqual([
      expect.objectContaining({ thread_id: threadId, checkpoint_ns: '', checkpoint_id: id }),
    ]);
    expect(writes.length).toBeGreaterThan(0);
    for (const write of writes) {
      expect(write).toEqual(
        expect.objectContaining({ thread_id: threadId, checkpoint_ns: '', checkpoint_id: id }),
      );
    }
  });

  it('a waiting card keeps its pause: the yes pays, then one checkpoint', async () => {
    const { answer } = await carded('rui@example.com', [reply(1)]);
    expect(await answer(true)).toMatchObject({ transfer: { status: 'sent' } });
    expect((await store.getAccount('rui@example.com'))?.balanceAgorot).toBe(100_000 - 1050);
    const { checkpoints } = await saved(await threadOf('rui@example.com'));
    expect(checkpoints).toHaveLength(1);
  });

  it("another thread's checkpoints stay", async () => {
    const model = new ScriptedModel([reply(1), reply(2)]);
    const { assistant, ask } = await setUp('kai@example.com', model);
    // A run straight through the graph, with no lock and no delete,
    // leaves a checkpoint per step.
    const input = { messages: [new HumanMessage('One.')], owner: 'kai@example.com' };
    await assistant.graphs.account.invoke(input, on('kai-other', 'kai@example.com'));
    const before = (await saved('kai-other')).checkpoints.length;
    expect(before).toBeGreaterThan(1);
    expect(await ask('Hi.')).toMatchObject({ kind: 'answered' });
    expect((await saved('kai-other')).checkpoints).toHaveLength(before);
    // A delete cut off halfway, older checkpoints gone but their writes
    // left: the next one deletes those writes too.
    const [latest] = (await saved('kai-other')).checkpoints.sort((a, b) => (a.checkpoint_id < b.checkpoint_id ? 1 : -1));
    const older = { thread_id: 'kai-other', checkpoint_id: { $lt: latest?.checkpoint_id } };
    await connection.collection(CHECKPOINT_COLLECTIONS.account.checkpoints).deleteMany(older);
    await savers.account.keepLatest('kai-other');
    const { writes } = await saved('kai-other');
    expect(writes.every((w) => w.checkpoint_id === latest?.checkpoint_id)).toBe(true);
  });
});

describe('the delete itself', () => {
  it('runs once the run settled, still inside the lock, after a failure too', async () => {
    const locks = processLocks();
    const seen: string[] = [];
    const after = async () => {
      seen.push(`after; lock held: ${!locks.take('t-1')}`);
    };
    const ok = onThread(locks, 't-1', async () => (seen.push('run'), 'answer'), after);
    expect(await ok).toBe('answer');
    const failing = onThread(locks, 't-1', async () => {
      seen.push('run');
      throw new Error('boom');
    }, after);
    await expect(failing).rejects.toThrow('boom');
    expect(seen).toEqual(['run', 'after; lock held: true', 'run', 'after; lock held: true']);
    // A run refused with a 409 deletes nothing: another run is in progress.
    locks.take('t-1');
    await expect(onThread(locks, 't-1', async () => 'answer', after)).rejects.toMatchObject({ status: 409 });
    expect(seen).toHaveLength(4);
  });

  it('a failed delete costs no answer, and its log names only the error', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const after = async () => {
      throw new TypeError('host db.example.net refused');
    };
    const locks = processLocks();
    expect(await onThread(locks, 't-2', async () => 'answer', after)).toBe('answer');
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]?.[0]);
    expect(line).toContain('TypeError');
    expect(line).not.toContain('refused');
    // The lock was freed: the next run on the thread goes through.
    expect(locks.take('t-2')).toBe(true);
  });
});
