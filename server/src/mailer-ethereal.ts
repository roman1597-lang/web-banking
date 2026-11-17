// Dev mail (D67): Nodemailer's Ethereal test inbox accepts the mail and
// never delivers it; the server log prints a preview link per mail.
// Deployed mail goes through an email API over HTTPS (D3, phase 6).
import nodemailer from 'nodemailer';
import type { Mailer } from './mailer';

export async function createEtherealMailer(): Promise<Mailer> {
  const account = await nodemailer.createTestAccount();
  const transport = nodemailer.createTransport({
    host: account.smtp.host,
    port: account.smtp.port,
    secure: account.smtp.secure,
    auth: { user: account.user, pass: account.pass },
  });
  return {
    async sendPasscode(to, code) {
      const info = await transport.sendMail({
        from: 'Web Banking <no-reply@web-banking.invalid>',
        to,
        subject: 'Your web banking passcode',
        text: `Your passcode is ${code}. It expires in 5 minutes.`,
      });
      console.log(`passcode mail for ${to}: ${nodemailer.getTestMessageUrl(info) || '(no preview link)'}`);
    },
  };
}
