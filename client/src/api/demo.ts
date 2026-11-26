// "Try the demo" (D125). The spec (`startDemo`) names the receiver and the
// shape of a demo email; the server still enforces the rule.

/** The one account a demo account may send money to. */
export const DEMO_RECEIVER = 'demo-receiver@example.com';

/** True for an email `POST /auth/demo` made: `demo-` + 16 hex at
 * example.com. The page only uses it to fill in the receiver. */
export function isDemoEmail(email: string): boolean {
  return /^demo-[0-9a-f]{16}@example\.com$/.test(email);
}
