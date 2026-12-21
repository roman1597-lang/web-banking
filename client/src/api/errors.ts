// The text users see for an error (D105): the client owns it. Fields are
// keyed by `details[].field`, banners by `code`; the server's `message` is
// for developers and is never shown or compared.
import { DEMO_RECEIVER } from './demo';

const FIELD_TEXT: Record<string, string> = {
  email: 'Enter a valid email address.',
  toEmail: 'Enter a valid email address.',
  password: 'Use 15 to 64 characters.',
  phone: 'Use the international format, such as +972501234567.',
  passcode: 'Use the 6-digit passcode from the email.',
  amountAgorot: 'Enter an amount of at least ₪0.01.',
  body: 'Some fields are invalid.',
};

/** The text under one field of a 400 VALIDATION_FAILED. */
export function fieldText(field: string): string {
  return FIELD_TEXT[field] ?? 'Check this field.';
}

const OOPS = 'Something went wrong on our side.';

// The banner texts of docs/design.md, section 1, by code.
const BANNER_TEXT: Record<string, string> = {
  VALIDATION_FAILED: 'Some fields are invalid.',
  EMAIL_TAKEN: 'This email is already registered.',
  EMAIL_UNDELIVERABLE: "We can't send email to this address. Use another one.",
  INVALID_PASSCODE: 'The passcode is wrong.',
  PASSCODE_EXPIRED: 'The passcode has expired. Ask for a new one.',
  TOO_MANY_TRIES: 'Too many wrong tries. Ask for a new passcode.',
  RESEND_TOO_SOON: 'Wait a minute before asking for a new passcode.',
  INVALID_CREDENTIALS: 'The email or password is wrong.',
  EMAIL_NOT_VERIFIED: 'Verify your email first.',
  TOO_MANY_ATTEMPTS: 'Too many failed logins. Try again later.',
  TOO_MANY_DEMOS: 'Too many demo logins from this network. Try again later.',
  NOT_LOGGED_IN: 'You are not logged in.',
  INVALID_REFRESH: 'Log in again.',
  INSUFFICIENT_FUNDS: 'The amount is more than your balance.',
  RECEIVER_NOT_FOUND: 'No verified account has that email.',
  SELF_TRANSFER: 'You cannot send money to yourself.',
  DEMO_RECEIVER_ONLY: `A demo account can send only to a demo account, such as ${DEMO_RECEIVER}.`,
  TOO_MANY_MESSAGES: 'Too many messages were sent. Try again later.',
  TOO_MANY_VOTES: 'Too many votes. Try again later.',
  ANSWER_NOT_FOUND: 'This answer takes no vote.',
  CHAT_UNAVAILABLE: 'Chat is unavailable right now. The rest of the bank still works.',
  THREAD_BUSY: 'Your last message is still being answered. Try again in a moment.',
  CONFIRMATION_NOT_FOUND: 'This transfer is no longer waiting for an answer.',
  TOO_MANY_CALLS: 'Too many video calls. Try again later.',
  CALLS_UNAVAILABLE: 'Video calls are unavailable right now. The rest of the bank still works.',
  SUPPORT_UNREACHABLE: "Support can't be reached right now. Try again later.",
  INVITE_NOT_FOUND: 'This link was already used or has ended.',
  INTERNAL_ERROR: OOPS,
};

/** The text for a code this page knows, else undefined. */
export function knownText(code: string): string | undefined {
  return Object.hasOwn(BANNER_TEXT, code) ? BANNER_TEXT[code] : undefined;
}

/** The text for an error code; an unknown code gets the 500 text. */
export function bannerText(code: string): string {
  return BANNER_TEXT[code] ?? OOPS;
}

/** A 429's wait in words. The calls' monthly cap (D201) can mean days, and
 * "12960 minutes" tells nobody anything. */
export function waitText(seconds: number): string {
  const inUnit = (size: number, unit: string) => {
    const count = Math.ceil(seconds / size);
    return `${count} ${unit}${count === 1 ? '' : 's'}`;
  };
  if (seconds <= 90 * 60) return inUnit(60, 'minute');
  if (seconds <= 48 * 3600) return inUnit(3600, 'hour');
  return inUnit(24 * 3600, 'day');
}

// 422 codes that belong to one field: shown under it, with no banner
// (docs/design.md section 1, Transfer).
const CODE_FIELD: Record<string, string> = {
  INSUFFICIENT_FUNDS: 'amountAgorot',
  RECEIVER_NOT_FOUND: 'toEmail',
  SELF_TRANSFER: 'toEmail',
  DEMO_RECEIVER_ONLY: 'toEmail',
};

/** The text under each field for an error answer, keyed by field: a
 * 400's named fields get the client's field text (D105); a 422 that
 * belongs to one field gets its own text there. Empty = a banner only. */
export function fieldErrors(
  code: string,
  details: { field: string }[] = [],
): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const d of details) texts[d.field] = fieldText(d.field);
  const field = CODE_FIELD[code];
  if (field !== undefined) texts[field] = bannerText(code);
  return texts;
}
