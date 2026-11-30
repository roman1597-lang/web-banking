// How a passcode reaches the user (D3, D67). Tests inject a fake that
// records each code; dev sends through Nodemailer's Ethereal
// (mailer-ethereal.ts), the deployed API through Resend (mailer-resend.ts).

import { PASSCODE_LIFETIME_MINUTES } from './limits';

// An `interface` describes a SHAPE: which methods an object must have. It
// has no code and vanishes at runtime. Any object with this method counts as
// a Mailer: the real one, or a fake in tests. That is what "inject" means:
// callers receive a Mailer and never care which one it is.
// `export` lets other files use the name `Mailer`.
export interface Mailer {
  // A method signature: name(parameter: type): return type.
  //   to: string   = the email address to send to.
  //   code: string = the passcode text (a string, so "000123" keeps its zeros).
  // `Promise<void>` = it is async (the mail takes time) and returns nothing
  // useful. If sending fails, the Promise rejects (throws for `await`).
  // A refused address rejects with MailRefusedError (D128).
  sendPasscode(to: string, code: string): Promise<void>;
}

/** D128: the mail provider refused this address, so the same address
 * will never work; sign-up answers 422, not a 500. Any other failure (a
 * bad key, a timeout, the provider down) stays a plain Error. */
// `extends Error` = a kind of Error; `instanceof` tells the two apart.
export class MailRefusedError extends Error {
  // `override` = replaces Error's own `name` field.
  override name = 'MailRefusedError';
}

/** The passcode mail's subject and text, shared by both real mailers
 * (Ethereal in dev, Resend deployed, D112). */
export function passcodeMail(code: string): { subject: string; text: string } {
  return {
    subject: 'Your web banking passcode',
    // Backticks = template literal: `${code}` is replaced by its value.
    text:
      `Your passcode is ${code}. ` +
      `It expires in ${PASSCODE_LIFETIME_MINUTES} minutes.`,
  };
}
