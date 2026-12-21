// Dev mail (D67): Nodemailer's Ethereal test inbox accepts the mail and
// never delivers it; the server log prints a preview link per mail.
// Deployed mail goes through Resend's HTTPS API (D112, mailer-resend.ts).

// Nodemailer = the Node library that sends email over SMTP. A *default*
// import (no braces) takes the package's main export and names it here.
import nodemailer from 'nodemailer';
// `type Mailer` = the shape only; `passcodeMail` = the shared subject + text.
import { callInviteMail, passcodeMail, type Mailer } from './mailer';

// Builds a Mailer. It is async because creating the test account is a
// network call to the Ethereal service. The return type `Promise<Mailer>`
// promises an object with a sendPasscode method.
export async function createEtherealMailer(): Promise<Mailer> {
  // Ethereal makes a throwaway SMTP account (host, port, user, password).
  // `await` pauses here until the network call finishes.
  const account = await nodemailer.createTestAccount();
  // A "transport" is the connection object that actually sends mail.
  // `{ ... }` below is an options object: each `key: value` is one setting.
  const transport = nodemailer.createTransport({
    host: account.smtp.host, // the mail server's address
    port: account.smtp.port,
    secure: account.smtp.secure, // true = TLS from the first byte
    auth: { user: account.user, pass: account.pass }, // login for the server
  });
  // Return an object that satisfies the `Mailer` interface.
  return {
    // No type annotations on (to, code): TypeScript infers them from `Mailer`
    // ("contextual typing").
    // `async` method: sending takes time, so it returns a Promise.
    async sendPasscode(to, code) {
      // sendMail resolves with an `info` object describing the sent message.
      const info = await transport.sendMail({
        // `.invalid` can never be a real domain
        from: 'Web Banking <no-reply@web-banking.invalid>',
        // `to,` is short for `to: to` (the address passed in).
        to,
        // `...` spreads the object: adds its `subject` and `text` fields.
        ...passcodeMail(code),
      });
      // Ethereal never delivers; instead it gives a web link where you can view
      // the mail. `||` = "if the left side is falsy (undefined/false/''), use
      // the right side".
      const link = nodemailer.getTestMessageUrl(info) || '(no preview link)';
      // Print the link in the server terminal (not sent to the user).
      console.log(`passcode mail for ${to}: ${link}`);
    },
    async sendCallInvite(to, topic, invite) {
      const info = await transport.sendMail({
        from: 'Web Banking <no-reply@web-banking.invalid>',
        to,
        ...callInviteMail(topic, invite),
      });
      const link = nodemailer.getTestMessageUrl(info) || '(no preview link)';
      console.log(`call mail: ${link}`);
    },
  };
}
