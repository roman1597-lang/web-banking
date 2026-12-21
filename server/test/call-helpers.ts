// Shared by the call tests: an empty `calls` collection and a fixed clock.

import type { Store } from '../src/store/store';
import { fileStore } from './mongo';

// Far in the future: the TTL monitor deletes by the real clock.
const T0 = Date.parse('2100-01-01T12:00:00.000Z');
/** `minutes` (and `ms`) after the test's start. */
export const at = (minutes: number, ms = 0) =>
  new Date(T0 + minutes * 60_000 + ms);

export async function emptyCalls(): Promise<Store> {
  const { connection, store } = await fileStore();
  await connection.collection('calls').deleteMany({});
  return store;
}

/** The code in a mailed link, `<APP_ORIGIN>/call#<code>`. */
export const codeOf = (link = '') => link.split('#')[1] ?? '';
