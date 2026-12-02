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

/** Sends each vote as one boolean score on the answer's trace. */
export function scoreSink(client: ScoreClient, environment: string): ScoreSink {
  // One send at a time, in vote order (review M1): the SDK sends a
  // timed-out batch once more, so two sends at once could let an older
  // vote arrive last and win in Langfuse.
  let sending = Promise.resolve();
  return {
    vote(traceId, answerId, value, firstAt) {
      sending = sending
        .then(() => {
          // Langfuse overwrites a score only when its id, name and
          // timestamp all match, so a changed vote sends the first vote's
          // time (D160). If Langfuse lost the trace, the score stays
          // unlinked there (D160).
          client.score.create({
            id: `vote-${answerId}`,
            traceId,
            name: 'user-vote',
            value: value === 'up' ? 1 : 0,
            dataType: 'BOOLEAN',
            environment,
            timestamp: firstAt.toISOString(),
          });
          // Sent now, not after the SDK's batch wait, so a restart loses
          // little. In 6.1.1 a failed send is logged by the SDK and flush
          // still resolves (review L2): its log holds the batch, which is
          // ids only.
          return client.flush();
        })
        // For a version whose flush rejects. By name only: the message
        // could repeat a setting. It never breaks the chain.
        .catch((err: unknown) => {
          const name = err instanceof Error ? err.name : 'unknown error';
          console.error(`Scores: a vote was not sent: ${name}`);
        });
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
