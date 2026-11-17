// Dev seed users (D98): two verified accounts at start, so the Postman
// runner can log in without reading a passcode email. loadSettings refuses
// them in production.
import type { SeedUsers } from './config';
import { hashPassword } from './services/password';
import { startingBalanceAgorot } from './services/signup';
import { type Account, newVersion, type Store } from './store/store';

export async function seedUsers(store: Store, seed: SeedUsers): Promise<void> {
  const passwordHash = await hashPassword(seed.password);
  for (const email of [seed.email, seed.receiverEmail]) {
    const account: Account = {
      email,
      verified: true,
      balanceAgorot: startingBalanceAgorot(),
      passwordHash,
      phone: '+972500000000',
      version: newVersion(),
    };
    if (!(await store.swapAccount(email, undefined, account))) throw new Error(`seed: ${email} already exists`);
  }
}
