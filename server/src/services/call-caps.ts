// The video call caps (D201). JaaS's free tier takes 25 users a month, so
// what we cap is how many different accounts call, not only how often.

import { ApiError } from '../errors';
import type { CallPlace, Store } from '../store/store';
import { AttemptLimiter } from './limiter';

// The D10 table's call row. Here, not in limits.ts, for the vote cap's
// reason: every value there is in the bot's prompt (chat-votes.ts).
const CALLS_PER_ACCOUNT = 10;
const CALL_WINDOW_MS = 60 * 60 * 1000;
const MAILS_PER_ACCOUNT = 1; // an hour, D202
const DEMO_PLACES = 20;
// JaaS's free monthly users; the 5 above DEMO_PLACES are for real accounts.
const SITE_PLACES = 25;
// D201's 30 days. JaaS counts by billing month, so in a 31-day one a few
// more callers than SITE_PLACES could fit: accepted.
const PLACE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const tooMany = (message: string, waitSeconds: number) =>
  new ApiError(429, 'TOO_MANY_CALLS', message, undefined, {
    'Retry-After': String(waitSeconds),
  });

/** Counts one mail about a call by the demo account `email` (D202). False =
 * it has had its mail this hour, and nothing is counted. */
export async function countCallMail(
  store: Store,
  email: string,
  now: Date,
): Promise<boolean> {
  const limit = new AttemptLimiter(
    store,
    'call:mail:',
    MAILS_PER_ACCOUNT,
    CALL_WINDOW_MS,
  );
  return (await limit.take(email, now.getTime())).wait === 0;
}

/** Counts one call by `caller`, or throws a 429 and counts nothing. Its
 * account holds one of the site's places until 30 days after its last
 * call. Call this last, after everything that can fail: a count is not
 * taken back later (the spec: only a 201 uses up a cap). */
export async function countCall(
  store: Store,
  caller: { email: string; demo: boolean },
  now: Date,
): Promise<void> {
  const nowMs = now.getTime();
  const hourly = new AttemptLimiter(
    store,
    'call:account:',
    CALLS_PER_ACCOUNT,
    CALL_WINDOW_MS,
  );
  const taken = await hourly.take(caller.email, nowMs);
  if (taken.wait > 0) {
    throw tooMany('Too many calls. Try again later.', taken.wait);
  }
  let holders: CallPlace[] | undefined;
  try {
    holders = await store.takeCallPlace(
      { email: caller.email, demo: caller.demo, at: now },
      {
        since: new Date(nowMs - PLACE_WINDOW_MS),
        demo: DEMO_PLACES,
        site: SITE_PLACES,
      },
    );
  } catch (err) {
    await giveBack();
    throw err;
  }
  if (!holders) return;
  await giveBack();
  // Full. For a demo caller with the demo places full, only a demo place
  // that ends helps, even when the whole site is full too.
  const demos = holders.filter((h) => h.demo);
  const demoFull = caller.demo && demos.length >= DEMO_PLACES;
  const inTheWay = demoFull ? demos : holders;
  // The first of those places to end; a new call by its holder renews it.
  const oldest = Math.min(...inTheWay.map((h) => h.at.getTime()));
  const wait = Math.ceil((oldest + PLACE_WINDOW_MS - nowMs) / 1000);
  throw tooMany(
    demoFull
      ? 'Demo accounts have reached their monthly limit of video calls.'
      : 'Video calls have reached their monthly limit.',
    Math.max(1, wait),
  );

  /** Takes the hourly count back. A failure is logged with no email and
   * hides neither the 429 nor the first error; the count ends by itself. */
  async function giveBack(): Promise<void> {
    try {
      await hourly.giveBack(taken);
    } catch {
      console.error('Calls: a count could not be given back');
    }
  }
}
