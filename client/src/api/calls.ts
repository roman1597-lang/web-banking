// Video calls with support (D207-D210): the API's types and the topics.
import type { components } from './schema';

export type Call = components['schemas']['Call'];
export type CallTopic = components['schemas']['CallTopic'];

/** What a call can be about, in the list's order. A `Record` must name
 * every topic of the spec, so a new one there fails the typecheck here. */
export const TOPICS: Record<CallTopic, string> = {
  transfer: 'A transfer',
  account: 'Login or account',
  assistant: 'The AI assistant',
  other: 'Something else',
};
