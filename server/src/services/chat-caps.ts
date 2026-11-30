// The chat's message caps (D141): their limiters, and what each one tells a
// user whose message it refuses. chat.ts counts a message in them.

import {
  CHAT_ACCOUNT_WINDOW_MS,
  CHAT_DAY_MS,
  CHAT_IP_WINDOW_MS,
  CHATS_PER_ACCOUNT,
  CHATS_PER_VISITOR_IP,
  CHATS_SHARED,
  CHATS_SITE,
} from '../limits';
import type { Store } from '../store/store';
import { AttemptLimiter } from './limiter';

/** The chat caps (D141). Like the login limits, they live in MongoDB
 * (D101), so a restart keeps the counts. */
export function createChatLimits(store: Store) {
  return {
    account: new AttemptLimiter(
      store,
      'chat:account:',
      CHATS_PER_ACCOUNT,
      CHAT_ACCOUNT_WINDOW_MS,
    ),
    ip: new AttemptLimiter(
      store,
      'chat:ip:',
      CHATS_PER_VISITOR_IP,
      CHAT_IP_WINDOW_MS,
    ),
    shared: new AttemptLimiter(
      store,
      'chat:shared:',
      CHATS_SHARED,
      CHAT_DAY_MS,
    ),
    site: new AttemptLimiter(store, 'chat:site:', CHATS_SITE, CHAT_DAY_MS),
  };
}
// `ReturnType<typeof f>` = the type of what f returns.
export type ChatLimits = ReturnType<typeof createChatLimits>;

/** One cap a message counts in: its limiter, its key, and what a user whose
 * message it refuses is told. */
export interface Cap {
  limit: AttemptLimiter;
  key: string;
  refusal: string;
}

// `all` = one count for everyone, so the key never changes.
export const sharedCap = (limits: ChatLimits): Cap => ({
  limit: limits.shared,
  key: 'all',
  refusal:
    'The chat has reached its daily limit for demo accounts and visitors. ' +
    'Try again later.',
});
export const siteCap = (limits: ChatLimits): Cap => ({
  limit: limits.site,
  key: 'all',
  refusal: 'The chat has reached its daily limit. Try again later.',
});
