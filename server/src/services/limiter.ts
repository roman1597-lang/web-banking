// A sliding-window attempt counter (D10, D69), in memory: one server
// process (D7) holds every count. take() checks and counts with no await
// in between, so requests sent at once cannot all pass the limit; it runs
// before the slow password check for the same reason.
// ("Sliding window" = only attempts from the last N minutes count; old ones
// drop out as time moves on.)

// A class bundles data (fields) with the functions that use it (methods).
// `export class` = other files can `new AttemptLimiter(...)`.
export class AttemptLimiter {
  // `private` = only code inside this class can touch it. `readonly` = the
  // variable cannot be reassigned (the Map's contents can still change).
  // Map: key (an email or IP) -> list of attempt times in milliseconds.
  // `number[]` = an array of numbers.
  private readonly attempts = new Map<string, number[]>();

  // Parameter properties: `private readonly limit: number` in the constructor
  // declares the field AND stores the argument in it. The empty `{}` body is
  // fine because nothing else is needed.
  // `constructor` runs on `new AttemptLimiter(5, 900000)`.
  constructor(
    private readonly limit: number, // max attempts inside the window
    private readonly windowMs: number, // window length in milliseconds
  ) {}

  /** Counts one attempt at `nowMs`: returns 0, or the whole seconds to wait. */
  // A method: a function that belongs to the class. Called as take(...).
  take(key: string, nowMs: number): number {
    // Keep only the attempts still inside the window (newer than now - window).
    // `?? []` = start with an empty list if this key is new.
    // `this.` = "the field of this object". `.filter` keeps the matches.
    const recent = (this.attempts.get(key) ?? []).filter(
      (t) => t > nowMs - this.windowMs,
    );
    // Save the trimmed list back under the key.
    this.attempts.set(key, recent);
    // `recent[0]` = the oldest kept attempt. Its type is `number | undefined`
    // (the list may be empty), hence the `!== undefined` check.
    const oldest = recent[0];
    // Limit reached: refuse, and say how long until the oldest attempt
    // leaves the window. `Math.ceil` rounds up to whole seconds; `Math.max(1,
    // ...)`
    // never returns 0, because 0 means "allowed".
    // `>=` = greater than or equal: the list is full.
    if (oldest !== undefined && recent.length >= this.limit) {
      return Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
    }
    // Allowed: record this attempt and return 0.
    // `.push` adds the new time at the end of the list.
    recent.push(nowMs);
    return 0;
  }

  /** Takes back the attempt counted at `atMs`: it was not a failure. */
  // `void` = returns nothing; it only changes the list.
  giveBack(key: string, atMs: number): void {
    // Get the list, or an empty one if the key is unknown.
    const recent = this.attempts.get(key) ?? [];
    // Find the position of that exact timestamp (-1 if absent).
    const i = recent.indexOf(atMs);
    // `splice(i, 1)` removes 1 element at position i.
    if (i >= 0) recent.splice(i, 1);
  }
}
