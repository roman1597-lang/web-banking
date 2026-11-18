// The only source of time (D81): services and, later, the JWT check read
// clock.now(), so a test can set and move the time.

// The shape of a clock: one method, now(), that returns a `Date` (JavaScript's
// built-in date-and-time object). Code asks `deps.clock.now()` instead of
// calling `new Date()` itself, so a test can pass a fake clock that returns
// any moment it likes (e.g. "6 minutes later" to test an expired passcode).
// `now(): Date` = a method named now that takes nothing and returns a Date.
export interface Clock {
  now(): Date;
}

// The real clock. `export const systemClock: Clock` = a constant, typed as a
// Clock. The value is an object literal `{ now: ... }`.
// `() => new Date()` is an arrow function with no parameters; `new Date()`
// with no argument means "right now".
export const systemClock: Clock = { now: () => new Date() };
