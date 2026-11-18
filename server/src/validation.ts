// Request bodies, checked with Zod (D14): one schema gives the check and the
// type. A failed check becomes VALIDATION_FAILED with one entry per bad
// field (D29). Lengths count characters (code points), as the spec's
// JSON Schema does, not UTF-16 units: an emoji is one character.

// Zod = a library for describing the shape of data. A "schema" both checks a
// value at runtime and gives TypeScript its type. (TypeScript types vanish at
// runtime, so data from the network must be checked by real code.)
// `{ z }` is a named import (curly braces); `z` holds all of Zod.
import { z } from 'zod';
import { ApiError, type FieldError } from './errors';

// Counts characters. `[...s]` spreads the string into an array of code
// points, so an emoji counts 1 (`s.length` would count 2). `.length` of that
// array is the count. No type is written: TypeScript infers `(s: string) => number`
// from the usage.
const chars = (s: string) => [...s].length;

/** Spec `Email`, checked as sent (after a trim), then lowercased (D62):
 * lowercasing first would turn a non-ASCII address, such as one with the
 * Kelvin sign U+212A, into a valid ASCII one. */
// A schema is built by chaining steps, run in order:
export const Email = z
  .string() // must be a string
  .trim() // remove spaces at both ends
  .max(254) // at most 254 chars (the email length limit)
  .pipe(z.email()) // hand the trimmed value to Zod's email check
  .transform((s) => s.toLowerCase()); // then lowercase it

/** Spec `Password` (D52): 15-64 characters, no character-type rules. */
export const Password = z
  .string()
  // `refine(test, message)`: if the test returns false, the check fails with
  // that message. `s` is the string being checked.
  .refine((s) => chars(s) >= 15, 'Use at least 15 characters.')
  .refine((s) => chars(s) <= 64, 'Use at most 64 characters.');

/** Spec `Phone` (D51): E.164. */
// A regular expression between slashes: `^` start; `\+` a literal plus;
// `[1-9]` one digit 1-9; `[0-9]{7,14}` 7 to 14 more digits; `$` end.
export const Phone = z
  .string()
  .regex(/^\+[1-9][0-9]{7,14}$/, 'Use the international format, such as +972501234567.');

// An object schema: each key names a field and its schema.
export const SignUpRequest = z.object({ email: Email, password: Password, phone: Phone });

/** Spec `VerifyRequest`: the password is checked for length only up to 64,
 * so a wrong one is always 401, never a hint (D61). */
export const VerifyRequest = z.object({
  email: Email,
  // Exactly 6 digits. The `z.string().regex(...)` message is what the client sees.
  passcode: z.string().regex(/^[0-9]{6}$/, 'Use the 6-digit passcode from the email.'),
  password: z.string().refine((s) => chars(s) <= 64, 'Use at most 64 characters.'),
});

/** Spec `LoginRequest`: like verify, the password is checked only up to 64
 * characters, so a wrong one is always 401. */
// `.shape` = the object's fields, so we reuse VerifyRequest's password rule.
export const LoginRequest = z.object({ email: Email, password: VerifyRequest.shape.password });

/** Spec `TransferRequest`: whole agorot, 1 up to the spec's maximum (D4). */
export const TransferRequest = z.object({
  toEmail: Email,
  // number, whole (no decimals: money is integer agorot), 1 or more, at most
  // the limit. `9_007_199_254` - the `_` is a digit separator, ignored.
  amountAgorot: z.number().int().min(1).max(9_007_199_254),
});

/** Spec `EmailOnly`. */
export const EmailOnly = z.object({ email: Email });

/** Parses `body` or throws VALIDATION_FAILED naming each bad field. */
// A generic function: `<T extends z.ZodType>` means "T is any Zod schema";
// the caller's actual schema fills it in. `body: unknown` = anything, since
// we do not trust the client. `z.output<T>` = the type the schema produces
// (after transforms), so each caller gets the right type back.
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  // safeParse never throws; it returns { success: true, data } or
  // { success: false, error }.
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  // Turn each Zod issue into our { field, message } shape. `.map` builds a
  // new array by applying the arrow function to every element.
  const details: FieldError[] = result.error.issues.map((issue) => ({
    // `issue.path` = where the problem is, e.g. ['email']; joined with '.'
    // for nested fields. An empty path means the whole body.
    field: issue.path.length > 0 ? issue.path.join('.') : 'body',
    message: issue.message,
  }));
  // The error handler (errors.ts) turns this into the 400 JSON reply.
  throw new ApiError(400, 'VALIDATION_FAILED', 'Some fields are invalid.', details);
}
