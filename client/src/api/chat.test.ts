// The chat's pure parts: which route each asker uses, and what the panel
// promises about a saved chat (D140, D142, D10).
import { describe, expect, it } from 'vitest';
import { chatNotice, chatPath } from './chat';
import { bannerText } from './errors';

describe('chat', () => {
  it('only a logged-out visitor uses the visitor route', () => {
    expect(chatPath('account')).toBe('/chat');
    expect(chatPath('demo')).toBe('/chat');
    expect(chatPath('visitor')).toBe('/chat/visitor');
  });

  it.each([
    ['account', 'for 7 days after your last message'],
    ['demo', 'until your demo ends'],
    ['visitor', 'for 24 hours after your last message'],
  ] as const)('%s: says how long, who answers, what not to type', (who, how) => {
    const text = chatNotice(who);
    expect(text).toContain(how);
    expect(text).toContain('Claude');
    expect(text).toContain('Langfuse');
    expect(text).toContain("Don't type personal details");
  });

  it('its two errors have their own text', () => {
    expect(bannerText('TOO_MANY_MESSAGES')).toContain('Too many messages');
    expect(bannerText('CHAT_UNAVAILABLE')).toContain('rest of the bank');
  });
});
