// Reads one cookie from the request's Cookie header. Express 5 does not
// parse cookies, and ours (a JWT, base64url) hold no `=`, `;` or escapes,
// so a split is enough.

// A cookie header looks like: "access_token=abc; refresh_token=xyz".
// `IncomingMessage` = Node's raw HTTP request (type-only import). Express's
// `req` extends it, and so does a Socket.IO handshake (`socket.request`),
// so one reader serves routes and sockets (D131).
import type { IncomingMessage } from 'node:http';

// Returns the cookie's value, or `undefined` if the cookie is not there.
// `string | undefined` is a union type: one of the two.
// `name: string` is a parameter: the cookie name the caller wants.
export function readCookie(
  req: IncomingMessage,
  name: string,
): string | undefined {
  // `req.headers.cookie` is the raw header text, or undefined if the browser
  // sent none. `??` (nullish coalescing) means "use the right side if the left
  // is undefined or null", so we get '' instead of a crash.
  // `.split(';')` cuts the text at each `;` into an array of "name=value"
  // parts.
  // `for (const part of array)` loops over each element in turn.
  for (const part of (req.headers.cookie ?? '').split(';')) {
    // `.trim()` removes the space after the `;`. `.split('=')` cuts at `=`.
    // `const [key, value] = ...` is array destructuring: first piece into
    // `key`, second into `value`. (With `noUncheckedIndexedAccess` on, each
    // may be undefined, which the check below handles.)
    const [key, value] = part.trim().split('=');
    // `===` is strict equality (no type conversion, unlike `==`).
    // `&& value` also requires a non-empty value (an empty string is falsy).
    // `return value` ends the loop and the function with the cookie's value.
    if (key === name && value) return value;
  }
  // No part matched: report "not found".
  return undefined;
}
