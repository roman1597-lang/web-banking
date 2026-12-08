// The numbers of the D10 table in PROGRESS.md, in one place: the services,
// models, validation and mailer read them here, and the chatbot's rules
// (chat-rules.ts) are built from them, so both state the same numbers: a
// new limit goes into those rules too. Not here:
// - the vote limit (D146): services/chat-votes.ts, since every value here
//   is in the prompt, which can't change after the held-out score (D138);
// - the assistant's card lifetime (D170): assistant/transfer.ts, for the
//   same reason (D186);
// - rules with no number: at most the balance, no transfer to yourself;
// - numbers outside D10: token lifetimes (D32), password length (D52),
//   Idempotency-Key lifetime (D64), the largest amount (D65).
// This file imports nothing, so any file can import it.

// `export const` = other files can import these named numbers.
// Milliseconds: 1,000 in a second.
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

// Passcode
export const PASSCODE_LIFETIME_MINUTES = 5; // the email states it too
export const PASSCODE_LIFETIME_MS = PASSCODE_LIFETIME_MINUTES * MINUTE_MS;
// Also the most tries a stored sign-up may have (account-model.ts): lower
// it, and a sign-up stored with more may fail that check on its next write.
export const PASSCODE_TRIES = 5;
// The same wait as a number and in words: change both together.
export const RESEND_AFTER_MS = MINUTE_MS;
export const RESEND_AFTER_TEXT = 'a minute';

// Login: failed tries inside the sliding window, then 429
export const LOGIN_FAILURES_PER_EMAIL = 5;
export const LOGIN_FAILURES_PER_IP = 20;
export const LOGIN_WINDOW_MS = 15 * MINUTE_MS;

// Transfers: "more than 0, whole agorot" makes 1 agora the smallest (D4)
export const MIN_TRANSFER_AGOROT = 1;

// Starting balance: random, in whole shekels, both ends included (D90)
export const MIN_STARTING_BALANCE_SHEKELS = 1_000;
export const MAX_STARTING_BALANCE_SHEKELS = 10_000;

// Dashboard: how many of the newest transactions it shows
export const RECENT_TRANSACTIONS = 10;

// Demo (D125): logins per IP inside the sliding window, and its lifetime
export const DEMOS_PER_IP = 20;
export const DEMO_WINDOW_MS = HOUR_MS;
export const DEMO_LIFETIME_MS = 24 * HOUR_MS;

// Chat (D142): the newest turns a chat keeps; a question and its answer
// are two, so keep it even, or a chat could start with an answer.
export const CHAT_TURNS_KEPT = 20;
// The newest saved turns the model gets, refused ones not counted (D147).
export const CHAT_TURNS_SENT = 4;
export const CHAT_MESSAGE_CHARS = 1_000;
export const CHAT_LIFETIME_MS = 7 * 24 * HOUR_MS; // after the last message
export const VISITOR_CHAT_LIFETIME_MS = 24 * HOUR_MS; // the cookie's too

// Chat messages (D141), inside sliding windows: per account, demo or real;
// per visitor IP; for all demo accounts and visitors together; for the site
export const CHATS_PER_ACCOUNT = 30;
export const CHAT_ACCOUNT_WINDOW_MS = HOUR_MS;
export const CHATS_PER_VISITOR_IP = 10;
export const CHAT_IP_WINDOW_MS = HOUR_MS;
export const CHATS_SHARED = 400;
export const CHATS_SITE = 500;
export const CHAT_DAY_MS = 24 * HOUR_MS; // the window of those two
