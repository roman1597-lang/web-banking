// Every error is JSON { code, message, details? } with its HTTP status,
// sent from this one handler (D9, D29). An unexpected error is logged here
// and reaches the client only as INTERNAL_ERROR, never its stack or message.
import type { ErrorRequestHandler } from 'express';

export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'EMAIL_TAKEN'
  | 'INVALID_PASSCODE'
  | 'PASSCODE_EXPIRED'
  | 'TOO_MANY_TRIES'
  | 'RESEND_TOO_SOON'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_NOT_VERIFIED'
  | 'TOO_MANY_ATTEMPTS'
  | 'INVALID_REFRESH'
  | 'NOT_LOGGED_IN'
  | 'INSUFFICIENT_FUNDS'
  | 'RECEIVER_NOT_FOUND'
  | 'SELF_TRANSFER'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR';

export interface FieldError {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: FieldError[],
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** A body that express.json() cannot read (bad JSON, too large, bad charset). */
function isBodyError(err: unknown): err is { status: number; type: string } {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as { status?: unknown; type?: unknown };
  return typeof e.type === 'string' && typeof e.status === 'number' && e.status >= 400 && e.status < 500;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ApiError) {
    res.status(err.status).set(err.headers).json({
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }
  if (isBodyError(err)) {
    res.status(400).json({
      code: 'VALIDATION_FAILED',
      message: 'Some fields are invalid.',
      details: [{ field: 'body', message: 'Send a JSON object.' }],
    });
    return;
  }
  console.error(err);
  res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.' });
};
