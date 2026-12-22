// The video call caps (D201). JaaS's free tier takes 25 users a month, so
// what we cap is how many different accounts call, not only how often.
// Below them, the day's call mails (D212).

import { ApiError } from '../errors';
import type { CallPlace, Store } from '../store/store';
import { AttemptLimiter, type Taken } from './limiter';

// The D10 table's call row. Here, not in limits.ts, for the vote cap's
// reason: every value there is in the bot's prompt (chat-votes.ts).
const CALLS_PER_ACCOUNT = 20;
const CALL_WINDOW_MS = 60 * 60 * 1000;
const DEMO_PLACES = 22;
// JaaS's free monthly users; the 3 above DEMO_PLACES are for real accounts.
const SITE_PLACES = 25;
// D201's 30 days. JaaS counts by billing month, so in a 31-day one a few
// more callers than SITE_PLACES could fit: accepted.
const PLACE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
// D212: Resend's free 100 mails a day carry the sign-up passcodes too.
const MAILS_SITE = 30;
const MAIL_WINDOW_MS = 24 * 60 * 60 * 1000;

const tooMany = (message: string, waitSeconds: number) =>
  new ApiError(429, 'TOO_MANY_CALLS', message, undefined, {
    'Retry-After': String(waitSeconds),
  });

/** Counts one call by `caller`, or throws a 429 and counts nothing. Its
 * account holds one of the site's places until 30 days after its last
 * call. Call this before the mail to support, never after it: a customer
 * over the caps must not mail them. So a mail that then fails still counts
 * (the spec, D210). */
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

// `all` = one count for everyone, so the key never changes.
const mailLimit = (store: Store) =>
  new AttemptLimiter(store, 'call:mail:', MAILS_SITE, MAIL_WINDOW_MS);
const noMailsLeft = (waitSeconds: number) =>
  tooMany(
    'Video calls have reached their daily limit. Try again later.',
    waitSeconds,
  );

/** Throws a 429 when the day's call mails are used up. Ask it before
 * `countCall`: a customer refused here must not hold a place for 30 days. */
export async function checkMails(store: Store, now: Date): Promise<void> {
  const wait = await mailLimit(store).wait('all', now.getTime());
  if (wait > 0) throw noMailsLeft(wait);
}

/** Counts one call mail, right before it is sent, or throws the same 429:
 * another customer may have taken the last one since `checkMails`. */
export async function takeMail(store: Store, now: Date): Promise<Taken> {
  const taken = await mailLimit(store).take('all', now.getTime());
  if (taken.wait > 0) throw noMailsLeft(taken.wait);
  return taken;
}

/** The mail was not sent: its count goes back, or an hour of refusals by
 * the mail service would close calls for a day. A failure here is only logged. */
export async function giveMailBack(store: Store, taken: Taken): Promise<void> {
  try {
    await mailLimit(store).giveBack(taken);
  } catch {
    console.error('Calls: a mail count could not be given back');
  }
}
