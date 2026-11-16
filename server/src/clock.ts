// The only source of time (D81): services and, later, the JWT check read
// clock.now(), so a test can set and move the time.
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
