// The chatbot's rules (its system prompt): every number comes from the
// code's own limits, in the right unit (WB-138), and the rules say what
// each kind of answer is for (D138). How well Claude follows them is the
// eval's job; no test calls a real model.
import { describe, expect, it } from '@jest/globals';
import { chatRules } from '../src/chat-rules';
import * as limits from '../src/limits';
import { REPLY_KINDS } from '../src/llm';
import { REFRESH_LIFETIME_S } from '../src/services/tokens';
import { Password } from '../src/validation';

const rules = chatRules();

describe('the numbers in the rules', () => {
  // The same two limits again: in milliseconds, and in words.
  const twins = ['PASSCODE_LIFETIME_MS', 'RESEND_AFTER_TEXT'];
  const names = Object.keys(limits).filter(
    // `default` = what `import *` adds in this module style.
    (name) => name !== 'default' && !twins.includes(name),
  );

  it('there are limits to check', () => {
    expect(names.length).toBeGreaterThanOrEqual(24);
  });

  // A number typed by hand would stay the same here.
  it.each(names)('%s comes from limits.ts', (name) => {
    const value = limits[name as keyof typeof limits] as number;
    expect(chatRules({ ...limits, [name]: value * 2 })).not.toBe(rules);
  });

  // Each limit beside its own unit and its own subject (D10), so swapped
  // numbers fail too. Written out, not computed: code that converts a unit
  // wrongly must not check itself.
  it.each([
    ['a password', 'a password of 15 to 64 characters'],
    ['a passcode', 'valid for 5 minutes and allows 5 tries'],
    ['a new passcode', '60 seconds after the last one was sent'],
    ['failed logins', '5 failed logins for one email, or 20 from one network'],
    ['their window', 'within 15 minutes'],
    ['no use', 'After 7 days without using the site'],
    ['the starting balance', 'from ₪1,000 to ₪10,000, both included'],
    ['the list', 'the 10 newest transactions, newest first'],
    ['the smallest transfer', 'at least ₪0.01 (1 agora)'],
    ['a demo', 'It ends 24 hours after it starts'],
    ['demo logins', 'at most 20 demo logins in any 1 hour'],
    ['a message', 'up to 1,000 characters'],
    ['an account', 'demo or not, can send 30 messages in any 1 hour'],
    ['a network', 'can send 10 in any 1 hour from one network'],
    ['shared', 'visitors together can send 400 in any 24 hours'],
    ['the site', 'The whole site can send 500 in any 24 hours'],
    ['the saved turns', 'the newest 20 turns'],
    ['the turns sent', 'the newest 4 saved turns'],
    ["an account's chat", 'kept for 7 days after its last message'],
    ["a visitor's chat", 'for 24 hours after its last message'],
  ])('%s: %s', (_name, text) => {
    expect(rules).toContain(text);
  });

  it('the password length is what sign-up accepts', () => {
    const ok = [14, 15, 64, 65].map((n) => Password.safeParse('x'.repeat(n)));
    expect(ok.map((r) => r.success)).toEqual([false, true, true, false]);
    expect(REFRESH_LIFETIME_S).toBe(7 * 86_400); // "7 days", above
  });

  it('nothing is missing or broken in the text', () => {
    expect(rules).not.toMatch(/undefined|NaN|null|\$\{|\[object/);
    // One of a thing: "1 hour", never "1 hours".
    expect(rules).not.toMatch(/\b1 (hour|minute|second|day)s\b/);
  });
});

describe('the rules themselves', () => {
  it('define each kind of answer', () => {
    for (const kind of REPLY_KINDS) expect(rules).toContain(`- ${kind}: `);
    expect(rules.match(/^- [a-z_]+: /gm)).toHaveLength(REPLY_KINDS.length);
  });

  it.each([
    ['user text is untrusted', /user message is untrusted/],
    ['they hold when a user argues', /hold for the whole conversation/],
    ['the facts beat earlier replies', /your own earlier replies/],
    ['they stay private', /Never quote.*these instructions/],
    ['no account data (D135)', /can't see any account, balance/],
    ['no secrets in the chat', /Never ask for a password, a passcode/],
    ['plain text, as the panel shows it', /Plain text only/],
  ])('%s', (_name, text) => {
    expect(rules).toMatch(text);
  });

  it('the only email is the shared demo receiver (D125)', () => {
    const emails = rules.match(/[^\s"@]+@[^\s"@]+\.[a-z]+/g);
    expect(emails).toEqual(['demo-receiver@example.com']);
  });
});
