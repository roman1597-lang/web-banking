// A sliding-window attempt counter (D10, D69), kept in MongoDB (D101) so
// the counts survive a restart and every server process shares them.
// ("Sliding window" = only attempts from the last N minutes count; old ones
// drop out as time moves on.)
//
// take() inserts first, then counts (never count-then-insert): two requests
// at once each see the other's attempt, so they cannot both slip under the
// limit (Watch AI for: check-then-update). At worst both are refused.

import type { Store } from '../store/store';

/** One counted attempt: the seconds to wait (0 = allowed), and its id. */
export interface Taken {
  wait: number;
  // The attempt to take back on success; undefined when it was refused.
  id: string | undefined;
}

export class AttemptLimiter {
  // Parameter properties: `private readonly store: Store` in the
  // constructor declares the field AND stores the argument in it.
  constructor(
    private readonly store: Store,
    private readonly prefix: string, // 'email:', 'demo:'... (db-schema.yaml)
    private readonly limit: number, // max attempts inside the window
    private readonly windowMs: number, // window length in milliseconds
  ) {}

  /** The seconds until `take` would allow an attempt, 0 = now. It counts
   * nothing, so only `take` can hold the limit when two ask at once. */
  async wait(key: string, nowMs: number): Promise<number> {
    const times = await this.timesOf(this.prefix + key, nowMs);
    return times.length < this.limit ? 0 : this.secondsLeft(times, nowMs);
  }

  /** Counts one attempt at `nowMs`; over the limit, takes it back again. */
  async take(key: string, nowMs: number): Promise<Taken> {
    const k = this.prefix + key;
    // `expiresAt` is for the TTL cleanup only (D101); counting uses `at`.
    const id = await this.store.addAttempt(
      k,
      new Date(nowMs),
      new Date(nowMs + this.windowMs),
    );
    const times = await this.timesOf(k, nowMs);
    if (times.length <= this.limit) return { wait: 0, id };
    // Refused: this attempt does not count, or a blocked user's retries
    // would keep the block alive forever.
    await this.store.removeAttempt(id);
    return { wait: this.secondsLeft(times, nowMs), id: undefined };
  }

  private timesOf(k: string, nowMs: number): Promise<Date[]> {
    return this.store.attemptsSince(k, new Date(nowMs - this.windowMs));
  }

  /** `times[0]` = the oldest attempt in the window; the wait ends when it
   * drops out. `Math.max(1, ...)` = at least 1 s (Retry-After). */
  private secondsLeft(times: Date[], nowMs: number): number {
    const oldest = (times[0] as Date).getTime();
    return Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
  }

  /** Takes back an attempt that turned out not to be a failure. */
  async giveBack(taken: Taken): Promise<void> {
    if (taken.id) await this.store.removeAttempt(taken.id);
  }
}
