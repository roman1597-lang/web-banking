// Saving an assistant's answer (phase 9; D142, D177). Once a card has
// settled, the answer must reach the user even when its save fails: a
// 500 there, then a 404 for the settled card, would hide a payment.

import { randomUUID } from 'node:crypto';
import type { Deps } from '../app';
import type { Exchange } from '../store/store';

/** Saves the pair; with a settled card, a failed save logs its name and
 * still gives an id, so the answer goes out unsaved. */
export async function saveTurn(
  deps: Pick<Deps, 'store'>,
  owner: string,
  exchange: Exchange,
  now: Date,
  expiresAt: Date,
): Promise<{ id: string; unsaved?: true }> {
  try {
    return await deps.store.addToChat(owner, exchange, now, expiresAt);
  } catch (error) {
    if (!exchange.transfer) throw error;
    console.error(`Assistant: the answer was not saved: ${(error as Error)?.name}`);
    return { id: randomUUID(), unsaved: true }; // no vote can find it
  }
}
