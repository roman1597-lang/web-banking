// Request bodies, checked with Zod (D14): one schema gives the check and the
// type. A failed check becomes VALIDATION_FAILED with one entry per bad
// field (D29). Lengths count characters (code points), as the spec's
// JSON Schema does, not UTF-16 units: an emoji is one character.
import { z } from 'zod';
import { ApiError, type FieldError } from './errors';

const chars = (s: string) => [...s].length;

/** Spec `Email`, checked as sent (after a trim), then lowercased (D62):
 * lowercasing first would turn a non-ASCII address, such as one with the
 * Kelvin sign U+212A, into a valid ASCII one. */
export const Email = z
  .string()
  .trim()
  .max(254)
  .pipe(z.email())
  .transform((s) => s.toLowerCase());

/** Spec `Password` (D52): 15-64 characters, no character-type rules. */
export const Password = z
  .string()
  .refine((s) => chars(s) >= 15, 'Use at least 15 characters.')
  .refine((s) => chars(s) <= 64, 'Use at most 64 characters.');

/** Spec `Phone` (D51): E.164. */
export const Phone = z
  .string()
  .regex(/^\+[1-9][0-9]{7,14}$/, 'Use the international format, such as +972501234567.');

export const SignUpRequest = z.object({ email: Email, password: Password, phone: Phone });

/** Spec `VerifyRequest`: the password is checked for length only up to 64,
 * so a wrong one is always 401, never a hint (D61). */
export const VerifyRequest = z.object({
  email: Email,
  passcode: z.string().regex(/^[0-9]{6}$/, 'Use the 6-digit passcode from the email.'),
  password: z.string().refine((s) => chars(s) <= 64, 'Use at most 64 characters.'),
});

/** Spec `LoginRequest`: like verify, the password is checked only up to 64
 * characters, so a wrong one is always 401. */
export const LoginRequest = z.object({ email: Email, password: VerifyRequest.shape.password });

/** Spec `TransferRequest`: whole agorot, 1 up to the spec's maximum (D4). */
export const TransferRequest = z.object({
  toEmail: Email,
  amountAgorot: z.number().int().min(1).max(9_007_199_254),
});

/** Spec `EmailOnly`. */
export const EmailOnly = z.object({ email: Email });

/** Parses `body` or throws VALIDATION_FAILED naming each bad field. */
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const details: FieldError[] = result.error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join('.') : 'body',
    message: issue.message,
  }));
  throw new ApiError(400, 'VALIDATION_FAILED', 'Some fields are invalid.', details);
}
