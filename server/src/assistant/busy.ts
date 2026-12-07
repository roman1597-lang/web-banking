// One run per thread at a time (phase 9; D174, D168). Two runs on one
// thread both read the same checkpoint and the last to save wins: a turn
// is lost, and a new message that lands while a yes is paying is told
// "cancelled" though the money moves (#289's reviews). So a run takes
// its thread's busy mark first; a second one meanwhile is refused at
// once, never queued; the route will answer 409 (D173).

/** The threads with a run in progress. */
export interface ThreadLocks {
  /** Marks `threadId` busy; false when it already was. */
  take(threadId: string): boolean;
  free(threadId: string): void;
}

/** A run is already in progress on this thread. */
export class ThreadBusyError extends Error {
  constructor() {
    super('assistant: a run is already in progress on this thread');
    this.name = 'ThreadBusyError';
  }
}

/** This server process's marks, in memory (D174): Render Free runs one
 * process, and a restart ends its runs too. Several servers would need
 * a lock in MongoDB behind the same interface. */
export function processLocks(): ThreadLocks {
  const busy = new Set<string>();
  return {
    take(threadId) {
      if (busy.has(threadId)) return false;
      busy.add(threadId);
      return true;
    },
    free(threadId) {
      busy.delete(threadId);
    },
  };
}

/** Runs `run` alone on `threadId`, or throws `ThreadBusyError`. `take`
 * checks and marks in one step with no await between, and Node runs one
 * piece of JavaScript at a time, so two calls cannot both pass. The mark
 * is freed when `run`'s promise settles, by an error too: so `run` must
 * settle only after its last effect (await the graph; read a stream
 * inside it). A run that never settles holds its thread until a restart;
 * the time budget's task ends a model call that hangs. */
export async function alone<T>(
  locks: ThreadLocks,
  threadId: string,
  run: () => Promise<T>,
): Promise<T> {
  if (!locks.take(threadId)) throw new ThreadBusyError();
  try {
    return await run();
  } finally {
    locks.free(threadId);
  }
}
