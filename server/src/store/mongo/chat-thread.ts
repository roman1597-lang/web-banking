// A chat's thread id before its first run (phase 9; D174, D142). The
// assistant locks a run by its thread, so the id must exist before the
// run: two first messages each making their own id would never meet one
// lock (#291's review).

import { randomUUID } from 'node:crypto';
import type { Model } from 'mongoose';
import type { Chat } from '../store';
import { isDuplicateKey } from './models';

/** `owner`'s live chat's thread id; an empty chat ending at `expiresAt`
 * is made when there is none (Store.chatThread). */
export async function findOrStartChat(
  chats: Model<Chat>,
  owner: string,
  now: Date,
  expiresAt: Date,
): Promise<string> {
  if (!owner || !(expiresAt > now)) {
    throw new Error('chatThread: needs an owner and an end after now');
  }
  // An expired chat still on disk would make the unique index refuse
  // the new one. The date filter spares a live chat.
  await chats.deleteOne({ owner, expiresAt: { $lte: now } });
  // Finds the live chat or makes an empty one, atomically. The end is
  // set only on a new chat: only a saved message extends one.
  const upsert = () =>
    chats
      .findOneAndUpdate(
        { owner, expiresAt: { $gt: now } },
        { $setOnInsert: { threadId: randomUUID(), turns: [], expiresAt } },
        { upsert: true, returnDocument: 'after', projection: { _id: 0 } },
      )
      .lean<Chat>();
  // Two first messages at once: the index refuses the second insert,
  // and its one retry finds the first one's chat.
  const chat = await upsert().catch((error: unknown) => {
    if (isDuplicateKey(error)) return upsert();
    throw error;
  });
  if (!chat) throw new Error('chatThread: the upsert returned none');
  return chat.threadId;
}
