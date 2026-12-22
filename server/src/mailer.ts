// How a passcode reaches the user (D3, D67). Tests inject a fake that
// records each code; dev sends through Nodemailer's Ethereal
// (mailer-ethereal.ts), the deployed API through Resend (mailer-resend.ts).

import { PASSCODE_LIFETIME_MINUTES } from './limits';
import { ANSWER_MINUTES } from './services/calls';
import type { CallTopic } from './store/store';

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
  /** Mails support a call's topic and link (D205); fails as sendPasscode
   * does. MailNotSentError = it surely was not sent. */
  sendCallInvite(to: string, topic: CallTopic, link: string): Promise<void>;
}

/** The provider answered that it did not send the mail. After any other
 * failure, such as a timeout, the mail may still arrive. */
export class MailNotSentError extends Error {
  override name = 'MailNotSentError';
}

/** D128: the mail provider refused this address, so the same address
 * will never work; sign-up answers 422, not a 500. Any other failure (a
 * bad key, a timeout, the provider down) is not one. */
// `extends Error` = a kind of Error; `instanceof` tells the two apart.
export class MailRefusedError extends MailNotSentError {
  // `override` = replaces Error's own `name` field.
  override name = 'MailRefusedError';
}

/** One mail's subject and plain text. */
export interface Mail {
  subject: string;
  text: string;
}

// The topics in words, as the customer's list shows them. No free text: the
// customer's own words never reach this mail (D207).
const TOPIC_TEXT: Record<CallTopic, string> = {
  transfer: 'a transfer',
  account: 'login or account',
  assistant: 'the AI assistant',
  other: 'something else',
};

/** The mail to support about a new call (D208). It names no customer. */
export function callInviteMail(topic: CallTopic, link: string): Mail {
  return {
    subject: `A customer is calling: ${TOPIC_TEXT[topic]}`,
    text:
      'A customer of the web banking site is waiting in a video call. ' +
      `Topic: ${TOPIC_TEXT[topic]}.\n\n` +
      `Join as support:\n\n${link}\n\n` +
      `Join within ${ANSWER_MINUTES} minutes. The link works for the first ` +
      'person who joins, so do not forward this mail.',
  };
}

/** The passcode mail's subject and text, shared by both real mailers
 * (Ethereal in dev, Resend deployed, D112). */
export function passcodeMail(code: string): Mail {
  return {
    subject: 'Your web banking passcode',
    // Backticks = template literal: `${code}` is replaced by its value.
    text:
      `Your passcode is ${code}. ` +
      `It expires in ${PASSCODE_LIFETIME_MINUTES} minutes.`,
  };
}
