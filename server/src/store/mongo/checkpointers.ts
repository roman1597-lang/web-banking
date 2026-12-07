// The assistant's saved state (phase 9; D165, D168). LangGraph saves a
// "checkpoint", the graph's whole state, after each step of a run; a
// checkpointer ("saver") is where it puts them. Ours are two MongoDBSavers
// on the app's own MongoDB connection, so a paused or finished chat is
// still there after a restart (Render Free has no disk).
//
// Two savers, because one saver has one lifetime: accounts' threads live
// as long as their chat (7 days after the last write), a demo's 24 hours,
// so a demo's checkpoints end at most a day after its account. MongoDB
// deletes them itself, through a TTL index; no cleanup job.
//
// Each checkpoint repeats the whole state, so a thread grew with the
// square of its length (261 KB after 10 messages). After each run, its
// older checkpoints go (D179): `keepLatest`.

import {
  MongoDBSaver,
  type MongoDBSaverParams,
} from '@langchain/langgraph-checkpoint-mongodb';
import type { Connection } from 'mongoose';
import { CHAT_LIFETIME_MS, DEMO_LIFETIME_MS } from '../../limits';

/** The four collections; the library owns the shape of their documents. */
export const CHECKPOINT_COLLECTIONS = {
  account: {
    checkpoints: 'assistant_checkpoints',
    writes: 'assistant_checkpoint_writes',
  },
  demo: {
    checkpoints: 'assistant_demo_checkpoints',
    writes: 'assistant_demo_checkpoint_writes',
  },
  // `as const` = the names are fixed text, not just "some string".
} as const;

/** LangGraph's MongoDB saver, plus the delete of a thread's older
 * checkpoints (D179). */
export class Saver extends MongoDBSaver {
  /**
   * Deletes `threadId`'s checkpoints older than its latest, and their
   * writes. The latest stays with its pending writes: a waiting card's
   * pause and a failed run's results live there (#297). LangGraph reads
   * only the latest, found as the saver finds it: the greatest
   * `checkpoint_id` (ids sort by time). Call it only between runs: inside
   * the thread's lock (D174), once the run settled. Our graph has no
   * subgraphs, so every document is in the root namespace, `''`.
   * Safe only while each checkpoint holds every channel's whole value, as
   * ours do (`MessagesAnnotation`): a delta channel (LangGraph's
   * experimental `MessagesDeltaValue`) rebuilds its value from older
   * writes, which this deletes (#300's review). `db` is the saver's own
   * protected field: a library that renames it fails the typecheck.
   */
  async keepLatest(threadId: string): Promise<void> {
    const thread = { thread_id: threadId, checkpoint_ns: '' };
    const checkpoints = this.db.collection(this.checkpointCollectionName);
    const [latest] = await checkpoints
      .find(thread, { projection: { checkpoint_id: 1 } })
      .sort('checkpoint_id', -1)
      .limit(1)
      .toArray();
    if (!latest) return;
    const older = { ...thread, checkpoint_id: { $lt: latest.checkpoint_id } };
    await checkpoints.deleteMany(older);
    await this.db.collection(this.checkpointWritesCollectionName).deleteMany(older);
  }
}

/** One saver per kind of account; the graph is compiled with one. */
export interface Checkpointers {
  account: Saver;
  demo: Saver;
}

/**
 * Both savers, with their indexes made, or undefined when that failed:
 * the assistant is then off and the bank still starts (D143). It never
 * throws. `warn` gets one line saying so; server.ts leaves the default.
 */
export async function openCheckpointers(
  connection: Connection,
  warn: (line: string) => void = console.warn,
): Promise<Checkpointers | undefined> {
  try {
    // Mongoose's own client, so no second connection pool. The saver was
    // built against another version of the driver, whose types differ:
    // the cast says "trust me", and the tests run the pairing for real.
    const client =
      connection.getClient() as unknown as MongoDBSaverParams['client'];
    const saver = (kind: keyof Checkpointers, lifetimeMs: number) =>
      new Saver({
        client,
        dbName: connection.name, // the database the app already uses
        checkpointCollectionName: CHECKPOINT_COLLECTIONS[kind].checkpoints,
        checkpointWritesCollectionName: CHECKPOINT_COLLECTIONS[kind].writes,
        // Seconds. The saver stamps `upserted_at` on what it writes, and
        // setup() makes a TTL index on it: MongoDB deletes a document
        // `ttl` after that date.
        ttl: lifetimeMs / 1000,
      });
    const savers: Checkpointers = {
      account: saver('account', CHAT_LIFETIME_MS),
      demo: saver('demo', DEMO_LIFETIME_MS),
    };
    // setup() makes the indexes; it is safe to run at every start. It
    // does not throw: it returns the errors, so they are thrown here. A
    // saver without its TTL index would keep checkpoints forever.
    const errors = [
      ...(await savers.account.setup()),
      ...(await savers.demo.setup()),
    ];
    if (errors.length > 0) throw errors[0];
    return savers;
  } catch (err) {
    // The name only: the driver's message can name the host.
    const name = err instanceof Error ? err.name : 'unknown error';
    warn(
      `The assistant is off: its checkpoints could not be set up (${name})`,
    );
    return undefined;
  }
}
