// A sliding-window attempt counter (D10, D69), in memory: one server
// process (D7) holds every count. take() checks and counts with no await
// in between, so requests sent at once cannot all pass the limit; it runs
// before the slow password check for the same reason.
export class AttemptLimiter {
  private readonly attempts = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Counts one attempt at `nowMs`: returns 0, or the whole seconds to wait. */
  take(key: string, nowMs: number): number {
    const recent = (this.attempts.get(key) ?? []).filter((t) => t > nowMs - this.windowMs);
    this.attempts.set(key, recent);
    const oldest = recent[0];
    if (oldest !== undefined && recent.length >= this.limit) {
      return Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
    }
    recent.push(nowMs);
    return 0;
  }

  /** Takes back the attempt counted at `atMs`: it was not a failure. */
  giveBack(key: string, atMs: number): void {
    const recent = this.attempts.get(key) ?? [];
    const i = recent.indexOf(atMs);
    if (i >= 0) recent.splice(i, 1);
  }
}
