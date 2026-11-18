// Dev mail (D67): Nodemailer's Ethereal test inbox accepts the mail and
// never delivers it; the server log prints a preview link per mail.
// Deployed mail goes through an email API over HTTPS (D3, phase 6).

// Nodemailer = the Node library that sends email over SMTP. A *default*
// import (no braces) takes the package's main export and names it here.
import nodemailer from 'nodemailer';
import type { Mailer } from './mailer';

// Builds a Mailer. It is async because creating the test account is a
// network call to the Ethereal service. The return type `Promise<Mailer>`
// promises an object with a sendPasscode method.
export async function createEtherealMailer(): Promise<Mailer> {
  // Ethereal makes a throwaway SMTP account (host, port, user, password).
  const account = await nodemailer.createTestAccount();
  // A "transport" is the connection object that actually sends mail.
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
    async sendPasscode(to, code) {
      // sendMail resolves with an `info` object describing the sent message.
      const info = await transport.sendMail({
        from: 'Web Banking <no-reply@web-banking.invalid>', // `.invalid` can never be a real domain
        to,
        subject: 'Your web banking passcode',
        // Backticks = template literal: `${code}` is replaced by its value.
        text: `Your passcode is ${code}. It expires in 5 minutes.`,
      });
      // Ethereal never delivers; instead it gives a web link where you can view
      // the mail. `||` = "if the left side is falsy (undefined/false/''), use
      // the right side".
      console.log(`passcode mail for ${to}: ${nodemailer.getTestMessageUrl(info) || '(no preview link)'}`);
    },
  };
}
