// A vote's Langfuse score (D145, D160): the vote itself is already saved on
// its answer in MongoDB, so a score that fails to send loses nothing there.
// Set up in server.ts only (D81).

import { LangfuseClient } from '@langfuse/client';
import type { TracingSettings } from './config-chat';

/** Where a saved vote goes next. Undefined in Deps = tracing is off. */
export interface ScoreSink {
  vote(
    traceId: string,
    answerId: string,
    value: 'up' | 'down',
    firstAt: Date,
  ): void;
}

/** The two parts of LangfuseClient a vote uses, so a test can fake them. */
export type ScoreClient = {
  score: Pick<LangfuseClient['score'], 'create'>;
  flush(): Promise<void>;
};

/** Votes that wait while a send is out, at most (review 2, M3). Lost on a
 * restart; the votes themselves are saved in MongoDB (D160). */
export const MAX_WAITING = 1000;

type Score = Parameters<ScoreClient['score']['create']>[0];

/** Sends each vote as one boolean score on the answer's trace. */
export function scoreSink(client: ScoreClient, environment: string): ScoreSink {
  // One send at a time (review M1): the SDK sends a timed-out batch once
  // more, so two sends at once could let an older vote arrive last and win
  // in Langfuse. While one is out, only each answer's newest vote waits
  // (review 2, M3). A Map keeps the order votes were added in.
  const waiting = new Map<string, Score>();
  let draining = false;

  async function drain() {
    draining = true;
    // A Map's loop also visits entries added while it runs.
    for (const [answerId, score] of waiting) {
      waiting.delete(answerId);
      try {
        client.score.create(score);
        // Sent now, not after the SDK's batch wait. In 6.1.1 a failed send
        // is logged by the SDK and flush still resolves (review L2): its
        // log holds the batch, which is ids only.
        await client.flush();
      } catch (err) {
        // For a version whose flush rejects. By name only: the message
        // could repeat a setting. The next vote still goes.
        const name = err instanceof Error ? err.name : 'unknown error';
        console.error(`Scores: a vote was not sent: ${name}`);
      }
    }
    draining = false;
  }

  return {
    vote(traceId, answerId, value, firstAt) {
      // A newer vote replaces the waiting one and goes to the back.
      waiting.delete(answerId);
      if (waiting.size >= MAX_WAITING) {
        const oldest = waiting.keys().next().value;
        if (oldest !== undefined) waiting.delete(oldest);
        console.error(
          'Scores: too many votes waiting; the oldest was not sent',
        );
      }
      // Langfuse overwrites a score only when its id, name and timestamp
      // all match, so a changed vote sends the first vote's time (D160). If
      // Langfuse lost the trace, the score stays unlinked there (D160).
      waiting.set(answerId, {
        id: `vote-${answerId}`,
        traceId,
        name: 'user-vote',
        value: value === 'up' ? 1 : 0,
        dataType: 'BOOLEAN',
        environment,
        timestamp: firstAt.toISOString(),
      });
      if (!draining) void drain();
    },
  };
}

/** The real sink, with the same keys and environment as the traces. */
export function createScoreSink(
  settings: TracingSettings,
  environment: string,
): ScoreSink {
  // Seconds, as for the traces (tracing.ts): a LANGFUSE_TIMEOUT that is
  // not a number can't break it.
  return scoreSink(
    new LangfuseClient({ ...settings, timeout: 5 }),
    environment,
  );
}
