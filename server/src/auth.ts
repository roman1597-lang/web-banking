// The login check for protected routes (D5, D94): the access JWT from its
// httpOnly cookie, verified with the algorithm pinned to HS256, so a token
// with `alg: none` or another algorithm is refused, and with the time from
// the clock (D81). Anything wrong is 401 NOT_LOGGED_IN; the client then
// calls POST /auth/refresh and repeats the call.

// --- Imports -------------------------------------------------------------
// `import` pulls a name out of another file or package (like #include in C,
// but the compiler reads the real exports, not pasted text).
// `import type` imports names that exist ONLY for the type checker. They are
// erased when the code is compiled to JavaScript, so nothing is loaded at
// runtime.
//   RequestHandler = the type of an Express middleware function.
//   Response       = the type of the `res` object Express hands to handlers.
import type { RequestHandler, Response } from 'express';
// jwtVerify (from the `jose` library) checks a JWT: that the signature is
// valid, that it has not expired, and that the algorithm is allowed.
// JWT = JSON Web Token: a signed string that says "this user is logged in".
// `from 'jose'` with no `./` = a package installed in node_modules.
import { jwtVerify } from 'jose';
// `Deps` is the bundle of shared things (config, clock, ...) the app passes
// around. It is a type only, so it uses `import type`. './app' = a file in
// this same folder (the dot means "here").
import type { Deps } from './app';
// readCookie = our helper that reads one named cookie from a request.
import { readCookie } from './cookies';
// ApiError = our error class; the error handler turns it into JSON.
import { ApiError } from './errors';

/** A valid access token's owner and its end (`exp`). */
export interface Login {
  email: string;
  expiresAt: Date; // the socket server closes the socket then (D133)
}

/** Checks an access token; gives its Login, or undefined if it is bad. */
// The one token check, shared by requireLogin below and the Socket.IO
// handshake (sockets.ts, D131), so a socket is let in exactly when a route
// would be. `Pick<Deps, 'config' | 'clock'>` = only those two fields of
// Deps: the socket server is built before the app and has no store.
// The return type is a function: it takes the token text (or undefined)
// and returns a Promise of the Login (or undefined).
export function accessChecker(
  deps: Pick<Deps, 'config' | 'clock'>,
): (token: string | undefined) => Promise<Login | undefined> {
  // `const` = a variable that can never be reassigned (`let` can be).
  // The secret is a string; `jose` wants raw bytes. TextEncoder turns a
  // string into a Uint8Array (an array of bytes). `new` creates an object
  // from a class. This runs once, at startup, not per request.
  const key = new TextEncoder().encode(deps.config.jwtSecret);
  // The returned arrow function runs on every check. `async` means it may
  // wait (with `await`) and always returns a Promise (a value that arrives
  // later).
  return async (token) => {
    // `if (!token)` is true for undefined and for an empty string: there
    // is nothing to verify, so no login.
    if (!token) return undefined;
    // try/catch: run the code in `try`; if it throws, jump to `catch`.
    // jwtVerify throws on any bad token, and we want to handle that.
    try {
      // `await` pauses here until jwtVerify finishes (it is async).
      // `{ payload }` is destructuring: take the `payload` field out of
      // the returned object. The payload is the data inside the token.
      // Arguments:
      //   token = the string to check, key = the secret to check the
      //   signature with.
      //   algorithms: ['HS256'] = accept ONLY HMAC-SHA256. This blocks
      //   forged tokens that claim `alg: none` or a different algorithm.
      //   currentDate = "now", taken from our clock object instead of the
      //   system time, so tests can set the time (D81).
      const { payload } = await jwtVerify(token, key, {
        algorithms: ['HS256'],
        currentDate: deps.clock.now(),
      });
      // `payload.sub` ("subject") is the standard JWT field for who the
      // token is about; here it holds the user's email. `payload.exp` is
      // its end in SECONDS since 1970; every token we issue has one. A
      // token missing either counts as no login.
      const { sub, exp } = payload;
      if (typeof sub !== 'string' || typeof exp !== 'number') return undefined;
      // `* 1000`: a JavaScript Date counts milliseconds.
      return { email: sub, expiresAt: new Date(exp * 1000) };
    } catch {
      // `catch` with no (error) variable: we do not need the error.
      // A bad signature, an expired or malformed token: no login.
      return undefined;
    }
  };
}

// `export` makes this function usable from other files; without it, it
// stays private to this file.
// `function requireLogin(deps: Deps)` takes one parameter named `deps`.
// `: Deps` is a type annotation: "deps must be a Deps object".
// `: RequestHandler` after the parentheses is the RETURN type: this function
// returns an Express middleware, not a plain value.
export function requireLogin(deps: Deps): RequestHandler {
  // Build the token check once, when the routes are set up.
  const check = accessChecker(deps);
  // This is the middleware that Express calls on every request.
  // `(req, res, next) => {...}` is an arrow function. TypeScript infers the
  // parameter types from RequestHandler, so they need no annotations:
  //   req  = the incoming request, res = the response we may send,
  //   next = a function that passes control onward.
  return async (req, res, next) => {
    // The token is stored in a cookie named access_token. If the cookie is
    // missing, `check` gets undefined and gives undefined back.
    // `Login | undefined` is a union: a login, or no valid login.
    const login = await check(readCookie(req, 'access_token'));
    // `!login` is true when login is undefined: no valid login.
    if (!login) {
      // `next(error)` hands the error to Express's one error handler,
      // which sends the 401 JSON reply. 401 = "Unauthorized" (not logged
      // in). 'NOT_LOGGED_IN' is the machine-readable code; the last string
      // is the human message.
      // `new ApiError(...)` builds the error object; `next(...)` passes it on.
      next(new ApiError(401, 'NOT_LOGGED_IN', 'You are not logged in.'));
      // `return` stops the function. Without it, the code below would also
      // run and call next() a second time.
      return;
    }
    // `res.locals` is Express's scratch space for data that lives only for
    // this one request. Later handlers read the email from it.
    res.locals.email = login.email;
    // Success: continue to the next middleware or the route handler.
    // `next()` with no argument means "no error, carry on".
    next();
  };
}

/** The logged-in email that requireLogin put on the response. */
// `/** ... */` is a doc comment: editors show it when you hover the name.
// This helper reads the email back out, so other files never touch
// `res.locals` directly.
// `(res: Response)` = one parameter of type Response; `: string` after it =
// the function returns a string.
export function viewerEmail(res: Response): string {
  // `res.locals` has the loose type `any` (TypeScript cannot know what we
  // stored). `as string` is a type assertion: "trust me, it is a string".
  // It is only safe because requireLogin always runs first and sets it. It
  // is a promise to the compiler, not a runtime check.
  return res.locals.email as string;
}
