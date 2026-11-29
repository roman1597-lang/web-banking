// "Try the demo" (D125). The spec (`startDemo`) names the receiver; the
// server enforces the rule and says which account is a demo
// (`Account.demo`, WB-126), so the client keeps no copy of its email format.

/** The one account a demo account may send money to. */
export const DEMO_RECEIVER = 'demo-receiver@example.com';
