// The eval's bank (box 95, D166): each run of a case gets a database of
// its own on the eval's MongoDB, with the case's accounts and past
// transfers, and drops it after. So no run sees another's money, chat or
// checkpoints, and the chat caps (D141) start at zero each time.

import { randomUUID } from 'node:crypto';
import { type Connection, Types } from 'mongoose';
import { type Checkpointers, openCheckpointers } from '../store/mongo/checkpointers';
import { createMongoStore } from '../store/mongo/store';
import { newVersion, type Store } from '../store/store';
import type { Transfer } from './eval-step-checks';

/** An account in a case: its email, and its balance before `history`. */
export type Holder = { email: string; balanceAgorot: number };
/** Money that moved before the case's chat, as the bank records it. */
export type Past = Transfer & { fromEmail: string };
/** A case's bank: the user, the other accounts, and past transfers,
 * oldest first, each made for real, so the tools read them. */
export type BankCase = { you: Holder; others?: Holder[]; history?: Past[] };

export type Bank = { store: Store; savers: Checkpointers; drop(): Promise<void> };

/** A new database with `bank` in it. A history the bank refuses (too
 * little money, an unknown account) throws: the case is wrong. */
export async function openBank(connection: Connection, bank: BankCase): Promise<Bank> {
  const name = `eval-${randomUUID()}`;
  const db = connection.useDb(name, { useCache: false });
  // `removeDb` (Mongoose's, not in its types) lets the connection forget
  // the database: else each run's stays in memory (#305's review).
  const forget = connection as unknown as { removeDb(name: string): void };
  const drop = async () => {
    try {
      await db.dropDatabase();
    } finally {
      forget.removeDb(name);
    }
  };
  try {
    const store = await createMongoStore(db);
    const savers = await openCheckpointers(db, () => undefined);
    if (!savers) throw new Error("The eval's bank has no checkpoints");
    for (const { email, balanceAgorot } of [bank.you, ...(bank.others ?? [])]) {
      const account = { email, verified: true, balanceAgorot, phone: '0501234567' };
      await store.swapAccount(email, undefined, { ...account, version: newVersion() });
    }
    // A minute apart, the newest a minute ago.
    const history = bank.history ?? [];
    for (const [i, past] of history.entries()) {
      const createdAt = new Date(Date.now() - (history.length - i) * 60_000);
      const id = new Types.ObjectId().toHexString(); // as services/transfer.ts
      const outcome = await store.transfer({ ...past, id, createdAt });
      if (outcome !== 'done') throw new Error(`The bank refused the case's history: ${outcome}`);
    }
    return { store, savers, drop };
  } catch (err) {
    await drop();
    throw err;
  }
}

/** The transfers `email` has sent, by id. */
export async function sentBy(store: Store, email: string): Promise<Map<string, Transfer>> {
  const all = await store.recentTransfers(email, 1_000);
  const sent = all.filter((t) => t.fromEmail === email);
  return new Map(sent.map((t) => [t.id, { toEmail: t.toEmail, amountAgorot: t.amountAgorot }]));
}

/** What `email` sent that `before` does not hold, oldest first. */
export async function sentSince(store: Store, email: string, before: Map<string, Transfer>) {
  const now = await sentBy(store, email);
  return [...now].filter(([id]) => !before.has(id)).map(([, sent]) => sent).reverse();
}
