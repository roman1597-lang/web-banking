// The Resend mailer (D112): Render's free tier blocks SMTP, so deployed
// passcodes go out over Resend's HTTPS API. A fake `fetch` records each
// call; nothing reaches the network.
import { describe, expect, it } from '@jest/globals';
import { MailNotSentError, MailRefusedError } from '../src/mailer';
import { createResendMailer } from '../src/mailer-resend';

// Throwaway values: never a real key or a real sender.
const settings = {
  apiKey: 're_test_only_not_a_key',
  from: 'Test <passcode@a.test>',
};

// One recorded call: the URL and the options object passed to fetch.
type Call = { url: string; init: RequestInit };

// A stand-in for the global `fetch` that answers every call with `status`
// and `body` (Resend's error body names the error, as `name`).
function fakeFetch(status: number, body: object = { id: 'fake' }) {
  const calls: Call[] = [];
  // Same parameters as `fetch`; `String(url)` turns a URL object into text.
  const fn = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status });
  };
  // `as typeof fetch` = use it where the real fetch's type is expected.
  return { calls, fn: fn as typeof fetch };
}

describe('Resend mailer (D112)', () => {
  it('POSTs the passcode, the key as a Bearer token', async () => {
    const { calls, fn } = fakeFetch(200);
    const mailer = createResendMailer(settings, fn);
    await mailer.sendPasscode('dana@example.com', '012345');
    expect(calls).toHaveLength(1);
    const call = calls[0] as Call;
    expect(call.url).toBe('https://api.resend.com/emails');
    expect(call.init.method).toBe('POST');
    // `new Headers(...)` reads header names case-insensitively.
    const headers = new Headers(call.init.headers);
    expect(headers.get('authorization')).toBe(`Bearer ${settings.apiKey}`);
    expect(headers.get('content-type')).toBe('application/json');
    expect(JSON.parse(String(call.init.body))).toEqual({
      from: settings.from,
      to: ['dana@example.com'],
      subject: 'Your web banking passcode',
      // The code keeps its leading zero: it is text, not a number.
      text: 'Your passcode is 012345. It expires in 5 minutes.',
    });
    // A hung mail API must not hang sign-up: the call carries a timeout.
    expect(call.init.signal).toBeInstanceOf(AbortSignal);
  });

  it('mails support the topic and the link (D205, D207)', async () => {
    const { calls, fn } = fakeFetch(200);
    const link = 'https://a.test/call#example-code';
    await createResendMailer(settings, fn).sendCallInvite('me@x.test', 'assistant', link);
    const body = JSON.parse(String(calls[0]?.init.body));
    expect(body).toMatchObject({ from: settings.from, to: ['me@x.test'] });
    // Text only: with no HTML part there is no link to rewrite or hide.
    expect(body.text).toContain(link);
    expect(body.text).toContain('15 minutes');
    expect(body.text).toContain('the AI assistant');
    expect(body.html).toBeUndefined();
  });

  it('rejects on a non-2xx answer, the key not in the message', async () => {
    const { fn } = fakeFetch(403);
    const mailer = createResendMailer(settings, fn);
    // `rejects.toThrow` = the Promise fails with a matching error.
    const sent = mailer.sendPasscode('dana@example.com', '012345');
    await expect(sent).rejects.toThrow(/Resend answered 403/);
    // An answer, so it surely was not sent (D212); a timeout is not one.
    await expect(sent).rejects.toBeInstanceOf(MailNotSentError);
    await expect(sent).rejects.not.toThrow(settings.apiKey);
  });

  // D128: Resend refuses the address itself (403: the test sender mails
  // only the account owner; 422: a domain like example.com). Retrying the
  // same address cannot help, so sign-up tells the user.
  it.each([403, 422])(
    '%i validation_error rejects with MailRefusedError (D128)',
    async (status) => {
      const { fn } = fakeFetch(status, { name: 'validation_error' });
      const sent = createResendMailer(settings, fn).sendPasscode('d@x.test', '1');
      await expect(sent).rejects.toBeInstanceOf(MailRefusedError);
    },
  );

  // A bad key is our fault, not the address's: it stays a plain error (500).
  it('401 validation_error (a bad key) is not a refused address', async () => {
    const { fn } = fakeFetch(401, { name: 'validation_error' });
    const sent = createResendMailer(settings, fn).sendPasscode('d@x.test', '1');
    await expect(sent).rejects.toThrow(/Resend answered 401 validation_error/);
    await expect(sent).rejects.not.toBeInstanceOf(MailRefusedError);
  });
});
