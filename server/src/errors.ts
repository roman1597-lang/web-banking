// Every error is JSON { code, message, details? } with its HTTP status,
// sent from this one handler (D9, D29). An unexpected error is logged here
// and reaches the client only as INTERNAL_ERROR, never its stack or message.

// The type of an Express error-handling middleware: (err, req, res, next).
// `import type` brings in only the type, not runtime code.
import type { ErrorRequestHandler } from 'express';

// A string-literal UNION: a value of this type can be only one of these exact
// strings. A typo such as 'NOT_FOUNDD' is a compile error. (`|` = "or"; the
// leading `|` on each line is just formatting.)
// `export type` names a type so other files can use it. Each quoted word is
// one allowed value; `;` ends the statement.
export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'EMAIL_TAKEN'
  | 'EMAIL_UNDELIVERABLE'
  | 'INVALID_PASSCODE'
  | 'PASSCODE_EXPIRED'
  | 'TOO_MANY_TRIES'
  | 'RESEND_TOO_SOON'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_NOT_VERIFIED'
  | 'TOO_MANY_ATTEMPTS'
  | 'TOO_MANY_DEMOS'
  | 'INVALID_REFRESH'
  | 'NOT_LOGGED_IN'
  | 'INSUFFICIENT_FUNDS'
  | 'RECEIVER_NOT_FOUND'
  | 'SELF_TRANSFER'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'DEMO_RECEIVER_ONLY'
  | 'TOO_MANY_MESSAGES'
  | 'TOO_MANY_VOTES'
  | 'TOO_MANY_CALLS'
  | 'CALLS_UNAVAILABLE'
  | 'SUPPORT_UNREACHABLE'
  | 'INVITE_NOT_FOUND'
  | 'ANSWER_NOT_FOUND'
  | 'CONFIRMATION_NOT_FOUND'
  | 'THREAD_BUSY'
  | 'CHAT_UNAVAILABLE'
  | 'FOREIGN_ORIGIN'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR';

// One bad field in a request: which field, and what to tell the user.
// `interface` lists the fields an object must have, each with its type.
export interface FieldError {
  field: string;
  message: string;
}

// A class = a blueprint for objects. `extends Error` = it is a kind of
// JavaScript's built-in Error, so `throw` and `instanceof Error` work.
// `export class` makes the class available to other files.
export class ApiError extends Error {
  // A constructor runs on `new ApiError(...)`. Writing `readonly status:
  // number` in the parameter list is a TypeScript shortcut: it declares a
  // field AND assigns the argument to it. `readonly` = cannot be changed
  // afterwards.
  constructor(
    readonly status: number, // the HTTP status, e.g. 401
    readonly code: ErrorCode, // the machine-readable code
    message: string, // no `readonly`: passed to Error's own constructor below
    readonly details?: FieldError[], // optional (`?`), a list of FieldError
    // `Record<string, string>` = an object with string keys and string values
    // (HTTP headers, e.g. Retry-After). `= {}` is the default if omitted.
    readonly headers: Record<string, string> = {},
  ) {
    // Call the parent class's constructor with the message (required first
    // in a subclass constructor). `super` = the parent class (Error here).
    super(message);
    // Makes the error print as "ApiError" instead of "Error".
    // `this` = the object being built. `this.name` sets its `name` field.
    this.name = 'ApiError';
  }
}

/**
 * A body that express.json() cannot read (bad JSON, too large, bad charset).
 */
// `err is { status: number; type: string }` is a TYPE GUARD: when the function
// returns true, TypeScript treats `err` as that type in the caller.
// `unknown` = "some value whose type we have not checked yet". It is safer
// than `any`, because you must check it before you use it.
function isBodyError(err: unknown): err is { status: number; type: string } {
  // `typeof null` is 'object' in JS, so null needs its own check.
  // `typeof` gives the kind of value as text. `!==` = not equal.
  if (typeof err !== 'object' || err === null) return false;
  // `as {...}` = a type assertion: "treat it as this shape". Fields are
  // `unknown` because we have not checked them yet. `?` makes them optional.
  const e = err as { status?: unknown; type?: unknown };
  // Check both fields at runtime, and that the status is a 4xx client error.
  // `&&` joins the checks; all must be true. `>=` and `<` compare numbers.
  return (
    typeof e.type === 'string' &&
    typeof e.status === 'number' &&
    e.status >= 400 &&
    e.status < 500
  );
}

// The one error handler. Express calls it when any code calls `next(error)`
// or throws. Four parameters mark it as an error handler. `_req` and `_next`
// start with `_` because we do not use them.
// `=>` is an arrow function: a short way to write a function.
// `ErrorRequestHandler` is the type that says what the parameters are.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  // Our own deliberate error: send its status and JSON.
  // `instanceof` checks that `err` was made from the ApiError class.
  if (err instanceof ApiError) {
    // `.set(headers)` adds headers (e.g. Retry-After); `.json(...)` sends the
    // body. The calls are chained: each returns `res`, so the next can follow.
    res
      .status(err.status)
      .set(err.headers)
      .json({
        code: err.code,
        message: err.message,
        // Spread trick: add `details` only when it exists, so the key is
        // absent (not `undefined`) otherwise.
        ...(err.details ? { details: err.details } : {}),
      });
    // Stop: do not fall through to the next cases.
    // `return` ends this function right here.
    return;
  }
  // express.json() failed (malformed JSON etc.): answer with our 400 shape.
  // `if (...)` runs the block only when the check is true.
  if (isBodyError(err)) {
    // 400 = "bad request". The body has the same shape as every other error.
    res.status(400).json({
      code: 'VALIDATION_FAILED',
      message: 'Some fields are invalid.',
      details: [{ field: 'body', message: 'Send a JSON object.' }],
    });
    return;
  }
  // Anything else is a bug. Log the full error for the developer only.
  // `console.error` prints to the server's terminal, not to the client.
  console.error(err);
  // The client gets a generic message, so no stack trace or secret leaks.
  // 500 = "server error": the fault is on our side.
  res
    .status(500)
    .json({
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong on our side.',
    });
};
