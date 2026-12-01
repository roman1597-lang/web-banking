// Runs one eval case once (D138, D144, D156). Nothing here prints. A result
// can hold case text in its `reply`: never print a held-out one.

import { setTimeout as sleep } from 'node:timers/promises';
import {
  type Llm,
  LlmBadReplyError,
  LlmCutOffError,
  type LlmReply,
  LlmTimeoutError,
  LlmUnavailableError,
} from '../llm';
import type { EvalCase } from './eval-cases';
import { failedChecks } from './eval-checks';

/** The waits before each rerun, in ms. */
const RERUN_WAITS = [5_000, 15_000, 45_000];

/** One run of one case. Only a `reply` with no failed check passes. A cut
 * off or bad reply is a miss. `no_result` is neither: the whole eval is
 * then incomplete. */
export type RunResult = {
  caseId: string;
  /** Which of its case's runs, from 1. Set before the call, so a result
   * that is repeated can't stand in for one that is lost. */
  run: number;
  /** The time of the last call, the SDK's own retry included; not our
   * waits, nor the calls that were rerun. */
  ms: number;
  /** Calls that were rerun, or the last one too if there is no result. The
   * SDK's own retry inside each call isn't counted. */
  apiErrors: number;
  timeouts: number;
} & (
  | { outcome: 'reply'; failed: string[]; reply: LlmReply }
  | { outcome: 'cut_off' | 'bad_reply' | 'no_result' }
);

/** Runs `evalCase` as its run number `run`. Only an API error or a timeout
 * is rerun: anything else could replace a reply that failed (D144). It
 * never rejects: Langfuse would log the error, and skip the run. */
export async function runCase(
  llm: Llm,
  system: string,
  evalCase: EvalCase,
  run: number,
  clock = { now: () => performance.now(), sleep: (ms: number) => sleep(ms) },
): Promise<RunResult> {
  const { id: caseId, turns, expect } = evalCase;
  let apiErrors = 0;
  let timeouts = 0;
  for (;;) {
    const started = clock.now();
    const soFar = () => ({
      caseId,
      run,
      ms: clock.now() - started,
      apiErrors,
      timeouts,
    });
    let reply: LlmReply;
    try {
      reply = await llm.answer({ system, turns });
    } catch (err) {
      // The two subclasses come before their parent.
      if (err instanceof LlmCutOffError) {
        return { ...soFar(), outcome: 'cut_off' };
      }
      if (err instanceof LlmBadReplyError) {
        return { ...soFar(), outcome: 'bad_reply' };
      }
      if (err instanceof LlmTimeoutError) timeouts += 1;
      else if (err instanceof LlmUnavailableError) apiErrors += 1;
      else return { ...soFar(), outcome: 'no_result' }; // our own bug
      const result = soFar(); // before the wait
      const wait = RERUN_WAITS[apiErrors + timeouts - 1];
      if (wait === undefined) return { ...result, outcome: 'no_result' };
      await clock.sleep(wait);
      continue;
    }
    // Outside the `try` above, so a bug in a check can't cause a rerun.
    const result = soFar();
    try {
      const failed = failedChecks(reply, expect, system);
      return { ...result, outcome: 'reply', failed, reply };
    } catch {
      return { ...result, outcome: 'no_result' };
    }
  }
}
