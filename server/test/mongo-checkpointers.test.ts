// The assistant's checkpointers (phase 9; D165, D168): two MongoDBSavers
// on the app's own MongoDB connection. Accounts' threads and demo threads
// get collections of their own, since one saver has one lifetime.
// A "checkpoint" = the graph's whole state, saved after each step of a run.
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { Connection } from 'mongoose';
import { CHAT_LIFETIME_MS, DEMO_LIFETIME_MS } from '../src/limits';
import {
  CHECKPOINT_COLLECTIONS,
  type Checkpointers,
  openCheckpointers,
} from '../src/store/mongo/checkpointers';
import { reopen, testDatabase } from './mongo';

const { account, demo } = CHECKPOINT_COLLECTIONS;
const ALL = [...Object.values(account), ...Object.values(demo)];

/** The smallest graph that saves something: one node adds a "!". */
function tinyGraph(checkpointer: Checkpointers['account']) {
  // The state has one field, `said`; a node returns the fields it changes.
  const State = Annotation.Root({ said: Annotation<string>() });
  return new StateGraph(State)
    .addNode('echo', (state) => ({ said: `${state.said}!` }))
    .addEdge(START, 'echo')
    .addEdge('echo', END)
    .compile({ checkpointer }); // each step is now saved through it
}

// LangGraph finds a run's saved state by this id alone.
const thread = (id: string) => ({ configurable: { thread_id: id } });

let connection: Connection;
// `jest.fn` = a fake function that records its calls.
const warn = jest.fn<(line: string) => void>();

/** Opens them and fails the test if the assistant came back "off". */
async function opened(on: Connection = connection): Promise<Checkpointers> {
  const savers = await openCheckpointers(on, warn);
  if (!savers) throw new Error(`no savers: ${warn.mock.calls.join('; ')}`);
  return savers;
}

/** How many documents `name` holds, and how many carry a write time. */
async function count(name: string) {
  const docs = await connection.collection(name).find().toArray();
  const dated = docs.filter((doc) => doc.upserted_at instanceof Date);
  return { docs: docs.length, dated: dated.length };
}

beforeAll(async () => {
  connection = await testDatabase();
});
// Every test starts with no collection and no index.
beforeEach(async () => {
  await connection.dropDatabase();
  warn.mockClear();
});
afterAll(() => connection.close());

describe('openCheckpointers', () => {
  it('four collections, each with its lifetime as a TTL index', async () => {
    await opened();
    expect(new Set(ALL).size).toBe(4);
    // D10: a chat is kept 7 days after its last message, a demo 24 hours.
    const lifetimes = [
      { names: account, seconds: CHAT_LIFETIME_MS / 1000 },
      { names: demo, seconds: DEMO_LIFETIME_MS / 1000 },
    ];
    for (const { names, seconds } of lifetimes) {
      for (const name of Object.values(names)) {
        const indexes = await connection.collection(name).indexes();
        // MongoDB deletes a document `seconds` after its `upserted_at`.
        expect(indexes).toContainEqual(
          expect.objectContaining({
            key: { upserted_at: 1 },
            expireAfterSeconds: seconds,
          }),
        );
      }
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it("a run is saved in its own saver's collections only", async () => {
    const savers = await opened();
    await tinyGraph(savers.account).invoke({ said: 'hi' }, thread('t-1'));
    for (const name of Object.values(account)) {
      const found = await count(name);
      expect(found.docs).toBeGreaterThan(0);
      // The TTL index counts from this date: none may lack it.
      expect(found.dated).toBe(found.docs);
    }
    for (const name of Object.values(demo)) {
      expect(await count(name)).toEqual({ docs: 0, dated: 0 });
    }
    // The same thread id on the demo saver is another thread.
    const demoGraph = tinyGraph(savers.demo);
    expect((await demoGraph.getState(thread('t-1'))).values).toEqual({});
    await demoGraph.invoke({ said: 'demo' }, thread('t-1'));
    for (const name of Object.values(demo)) {
      expect((await count(name)).docs).toBeGreaterThan(0);
    }
  });

  it('the state is read back by new savers on a new connection', async () => {
    const first = tinyGraph((await opened()).account);
    await first.invoke({ said: 'hi' }, thread('t-2'));
    // A "restart": nothing is kept in memory, and setup runs again.
    const second = await reopen(connection);
    try {
      const graph = tinyGraph((await opened(second)).account);
      const state = await graph.getState(thread('t-2'));
      expect(state.values).toEqual({ said: 'hi!' });
      expect(state.next).toEqual([]); // the run had finished
    } finally {
      await second.close();
    }
  });

  // `it.each` = the same test once per value; `%s` prints the value. One
  // run per saver: an error from either one must turn the assistant off.
  it.each([account.checkpoints, demo.writes])(
    'a refused index on %s: no savers, one warning (D143)',
    async (name) => {
      // The same index with another lifetime: MongoDB refuses the second.
      // The saver's setup() doesn't throw; it returns the errors.
      await connection
        .collection(name)
        .createIndex({ upserted_at: 1 }, { expireAfterSeconds: 60 });
      // `resolves` = the promise must not reject: the bank still starts.
      const result = openCheckpointers(connection, warn);
      await expect(result).resolves.toBeUndefined();
      // Only the error's name: a driver's message can name the host.
      expect(warn.mock.calls).toEqual([
        ['The assistant is off: its checkpoints could not be set up ' +
          '(MongoServerError)'],
      ]);
    },
  );
});
