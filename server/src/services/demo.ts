// "Try the demo" (D125, his picks 2026-11-25). Resend's test sender
// (D112) mails only one address, so a visitor cannot sign up; the demo
// button (POST /auth/demo) makes a demo account instead.

/** The one demo account that never expires: demo accounts send to it. */
export const DEMO_RECEIVER = 'demo-receiver@example.com';
