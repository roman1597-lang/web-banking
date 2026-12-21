// Request bodies, checked with Zod (D14): one schema gives the check and the
// type. A failed check becomes VALIDATION_FAILED with one entry per bad
// field (D29). Lengths count characters (code points), as the spec's
// JSON Schema does, not UTF-16 units: an emoji is one character.

// Zod = a library for describing the shape of data. A "schema" both checks a
// value at runtime and gives TypeScript its type. (TypeScript types vanish at
// runtime, so data from the network must be checked by real code.)
// `{ z }` is a named import (curly braces); `z` holds all of Zod.
import { z } from 'zod';
// `type FieldError` inside the braces imports only the type, not runtime code.
import { ApiError, type FieldError } from './errors';
import { CHAT_MESSAGE_CHARS, MIN_TRANSFER_AGOROT } from './limits';
import { CALL_TOPICS } from './store/store';

// Counts characters. `[...s]` spreads the string into an array of code
// points, so an emoji counts 1 (`s.length` would count 2). `.length` of that
// array is the count. No type is written: TypeScript infers `(s: string) =>
// number`
// from the usage.
// `const chars = (s) => ...` is an arrow function stored in a constant.
const chars = (s: string) => [...s].length;

/** Spec `Email`, checked as sent (after a trim), then lowercased (D62):
 * lowercasing first would turn a non-ASCII address, such as one with the
 * Kelvin sign U+212A, into a valid ASCII one. */
// A schema is built by chaining steps, run in order:
// Each `.name(...)` call is one step; each step returns the schema so far,
// so the next `.` can follow. `export const` makes it usable elsewhere.
export const Email = z
  .string() // must be a string
  .trim() // remove spaces at both ends
  .max(254) // at most 254 chars (the email length limit)
  .pipe(z.email()) // hand the trimmed value to Zod's email check
  .transform((s) => s.toLowerCase()); // then lowercase it
// `(s) => s.toLowerCase()` is the step's function: `s` is the value so far,
// and `.toLowerCase()` returns it in lower case.

// The password's length (D52); the chatbot's rules state both numbers.
export const PASSWORD_MIN_CHARS = 15;
export const PASSWORD_MAX_CHARS = 64;

/** Spec `Password` (D52): 15-64 characters, no character-type rules. */
export const Password = z
  .string()
  // `refine(test, message)`: if the test returns false, the check fails with
  // that message. `s` is the string being checked.
  // `>=` = at least; `<=` = at most.
  .refine(
    (s) => chars(s) >= PASSWORD_MIN_CHARS,
    `Use at least ${PASSWORD_MIN_CHARS} characters.`,
  )
  .refine(
    (s) => chars(s) <= PASSWORD_MAX_CHARS,
    `Use at most ${PASSWORD_MAX_CHARS} characters.`,
  );

/** Spec `Phone` (D51): E.164. */
// A regular expression between slashes: `^` start; `\+` a literal plus;
// `[1-9]` one digit 1-9; `[0-9]{7,14}` 7 to 14 more digits; `$` end.
// `.regex(pattern, message)` checks the text matches the pattern.
export const Phone = z
  .string()
  .regex(
    /^\+[1-9][0-9]{7,14}$/,
    'Use the international format, such as +972501234567.',
  );

// An object schema: each key names a field and its schema.
// `z.object({...})` checks that the value is an object with these fields.
export const SignUpRequest = z.object({
  email: Email,
  password: Password,
  phone: Phone,
});

/** Spec `VerifyRequest`: the password is checked for length only up to 64,
 * so a wrong one is always 401, never a hint (D61). */
export const VerifyRequest = z.object({
  email: Email,
  // Exactly 6 digits. The `z.string().regex(...)` message is what the client
  // sees.
  // `^[0-9]{6}$` = start, exactly six digits 0-9, end.
  passcode: z
    .string()
    .regex(/^[0-9]{6}$/, 'Use the 6-digit passcode from the email.'),
  password: z
    .string()
    .refine(
      (s) => chars(s) <= PASSWORD_MAX_CHARS,
      `Use at most ${PASSWORD_MAX_CHARS} characters.`,
    ),
});

/** Spec `LoginRequest`: like verify, the password is checked only up to 64
 * characters, so a wrong one is always 401. */
// `.shape` = the object's fields, so we reuse VerifyRequest's password rule.
// `.password` picks that one field's schema out of the shape.
export const LoginRequest = z.object({
  email: Email,
  password: VerifyRequest.shape.password,
});

/** Spec `TransferRequest`: whole agorot, 1 up to the spec's maximum (D4). */
export const TransferRequest = z.object({
  toEmail: Email,
  // number, whole (no decimals: money is integer agorot), 1 or more, at most
  // the spec's 2^53 - 1 (D65): `Number.MAX_SAFE_INTEGER`, the largest whole
  // number JavaScript holds exactly.
  // `.int()` = whole number; `.min(...)` / `.max(...)` = the range limits.
  amountAgorot: z
    .number()
    .int()
    .min(MIN_TRANSFER_AGOROT)
    .max(Number.MAX_SAFE_INTEGER),
});

/** The optional `Idempotency-Key` header of POST /transfers (D64): 1 to 255
 * visible ASCII characters (`!` to `~`: no spaces). */
export const TransferHeaders = z.object({
  'Idempotency-Key': z
    .string()
    .regex(/^[!-~]{1,255}$/)
    .optional(),
});

/** Spec `VoteRequest` (D145): which of the caller's answers, and the vote.
 * Any other field is dropped. */
export const VoteRequest = z.object({
  answerId: z.uuid('Name an answer by its id.'),
  vote: z.enum(['up', 'down'], 'Vote up or down.'),
});

/** Spec `ConfirmationRequest` (D173): the card's id and yes or no, never
 * an amount or a receiver. Any other field is dropped. */
export const ConfirmationRequest = z.object({
  confirmationId: z.uuid('Name the card by its id.'),
  confirm: z.boolean('Answer true to send or false to cancel.'),
});

/** Spec `ChatRequest` (D141): 1-1,000 characters after a trim, so it cannot
 * be blank. Any other field, such as a role or a history, is dropped: the
 * server writes those (D142). */
export const ChatRequest = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Write a message.')
    // `\p{Cs}` with the `u` flag = half of a surrogate pair (half an emoji)
    // on its own: it cannot be sent as UTF-8. A whole emoji never matches.
    .refine((s) => !/\p{Cs}/u.test(s), 'Use valid Unicode text.')
    .refine(
      (s) => chars(s) <= CHAT_MESSAGE_CHARS,
      `Use at most ${CHAT_MESSAGE_CHARS} characters.`,
    ),
});

/** Spec `CallRequest` (D207): the topic, never who is calling. Any other
 * field is dropped. */
export const CallRequest = z.object({
  topic: z.enum(CALL_TOPICS, 'Pick a topic from the list.'),
});

/** Spec `InvitedCallRequest` (D205): the mailed link's code. Text in
 * another form gets the 404 of a wrong code. */
export const InvitedCallRequest = z.object({
  code: z.string().min(1).max(100),
});

/** Spec `EmailOnly`. */
// `{ email: Email }` = an object literal with one field.
export const EmailOnly = z.object({ email: Email });

/** Parses `body` or throws VALIDATION_FAILED naming each bad field. */
// A generic function: `<T extends z.ZodType>` means "T is any Zod schema";
// the caller's actual schema fills it in. `body: unknown` = anything, since
// we do not trust the client. `z.output<T>` = the type the schema produces
// (after transforms), so each caller gets the right type back.
export function parseBody<T extends z.ZodType>(
  schema: T,
  body: unknown,
): z.output<T> {
  // safeParse never throws; it returns { success: true, data } or
  // { success: false, error }.
  // `const result` holds that answer; the next line checks it.
  const result = schema.safeParse(body);
  // `if (result.success)` is true when the body passed. `return result.data`
  // hands back the checked (and transformed) value and ends the function.
  if (result.success) return result.data;
  // Turn each Zod issue into our { field, message } shape. `.map` builds a
  // new array by applying the arrow function to every element.
  // `: FieldError[]` = an array of FieldError objects.
  const details: FieldError[] = result.error.issues.map((issue) => ({
    // `issue.path` = where the problem is, e.g. ['email']; joined with '.'
    // for nested fields. An empty path means the whole body.
    // `? :` is the ternary: pick the first text if the test is true.
    field: issue.path.length > 0 ? issue.path.join('.') : 'body',
    message: issue.message,
  }));
  // The error handler (errors.ts) turns this into the 400 JSON reply.
  // `throw` stops the code here and hands the error to the caller.
  throw new ApiError(
    400,
    'VALIDATION_FAILED',
    'Some fields are invalid.',
    details,
  );
}
