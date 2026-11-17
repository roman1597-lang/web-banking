// Reads one cookie from the request's Cookie header. Express 5 does not
// parse cookies, and ours (a JWT, base64url) hold no `=`, `;` or escapes,
// so a split is enough.
import type { Request } from 'express';

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, value] = part.trim().split('=');
    if (key === name && value) return value;
  }
  return undefined;
}
