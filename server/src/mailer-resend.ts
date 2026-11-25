// Deployed mail (D112): Render's free tier blocks SMTP ports, so passcodes
// go out over Resend's HTTPS API. Dev keeps Ethereal (mailer-ethereal.ts)
// unless RESEND_API_KEY is set.

import type { MailSettings } from './config';
import { passcodeMail, type Mailer } from './mailer';

// Resend's send endpoint (resend.com/docs/api-reference/emails/send-email).
const SEND_URL = 'https://api.resend.com/emails';
// A hung mail API must not hold a sign-up open: give up after 10 s.
const TIMEOUT_MS = 10_000;

/** A Mailer that POSTs each passcode to Resend. `fetchFn` = the global
 * `fetch` by default; tests pass a fake that records each call. */
export function createResendMailer(
  settings: MailSettings,
  fetchFn: typeof fetch = fetch,
): Mailer {
  return {
    async sendPasscode(to, code) {
      const { subject, text } = passcodeMail(code);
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
      // The message names the status only: never the key or the address.
      if (!res.ok) throw new Error(`Resend answered ${res.status}`);
    },
  };
}
