// Deployed mail (D112): Render's free tier blocks SMTP ports, so passcodes
// go out over Resend's HTTPS API. Dev keeps Ethereal (mailer-ethereal.ts)
// unless RESEND_API_KEY is set.

import type { MailSettings } from './config';
import {
  callInviteMail,
  type Mail,
  MailNotSentError,
  MailRefusedError,
  passcodeMail,
  type Mailer,
} from './mailer';

// Resend's send endpoint (resend.com/docs/api-reference/emails/send-email).
const SEND_URL = 'https://api.resend.com/emails';
// A hung mail API must not hold a sign-up open: give up after 10 s.
const TIMEOUT_MS = 10_000;

/** A Mailer that POSTs each mail to Resend. `fetchFn` = the global
 * `fetch` by default; tests pass a fake that records each call. */
export function createResendMailer(
  settings: MailSettings,
  fetchFn: typeof fetch = fetch,
): Mailer {
  return {
    sendPasscode: (to, code) => send(to, passcodeMail(code)),
    sendCallInvite: (to, topic, link) => send(to, callInviteMail(topic, link)),
  };

  async function send(to: string, { subject, text }: Mail): Promise<void> {
    const res = await fetchFn(SEND_URL, {
      method: 'POST',
      // Resend reads the key as a Bearer token; the body is JSON.
      headers: {
        Authorization: `Bearer ${settings.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: settings.from, to: [to], subject, text }),
      // `AbortSignal.timeout(ms)` cancels the request after ms.
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // `res.ok` = a 2xx status. Anything else rejects, so sign-up's
    // rollback (D93) removes the account and the user can try again.
    if (res.ok) return;
    // The message names the status and Resend's error name only: never
    // the key or an address (Resend's own message can hold one).
    const name = await errorName(res);
    const why = `Resend answered ${res.status} ${name}`;
    // D128: 403 = the test sender mails only the owner; 422 = a refused
    // `to`, such as example.com. A 401 validation_error is a bad key.
    const refused =
      (res.status === 403 || res.status === 422) &&
      name === 'validation_error';
    throw refused ? new MailRefusedError(why) : new MailNotSentError(why);
  }
}

/** Resend's error body is `{ name, message, statusCode }`; `name` is the
 * stable part. Any other body gives 'unknown'. */
async function errorName(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json();
    // Narrow `unknown` step by step before reading a field.
    if (typeof body === 'object' && body !== null && 'name' in body) {
      return typeof body.name === 'string' ? body.name : 'unknown';
    }
  } catch {
    // Not JSON: fall through.
  }
  return 'unknown';
}
