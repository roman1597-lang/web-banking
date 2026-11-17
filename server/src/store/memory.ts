// The phase-2 store (D66): accounts in a Map. Each method checks and writes
// with no await in between, so a swap is atomic on Node's one thread.
import type { Account, RefreshToken, Store, Transfer } from './store';

function copy(account: Account): Account {
  return structuredClone(account);
}

export function createMemoryStore(): Store {
  const accounts = new Map<string, Account>();
  const refreshTokens = new Map<string, RefreshToken>();
  const transfers: Transfer[] = []; // oldest first
  return {
    async getAccount(email) {
      const found = accounts.get(email);
      return found ? copy(found) : undefined;
    },
    async swapAccount(email, expected, next) {
      const current = accounts.get(email);
      if (current?.version !== expected?.version) return false;
      if (next) accounts.set(email, copy(next));
      else accounts.delete(email);
      return true;
    },
    async putRefreshToken(token) {
      refreshTokens.set(token.hash, structuredClone(token));
    },
    async takeRefreshToken(hash) {
      const found = refreshTokens.get(hash);
      refreshTokens.delete(hash);
      return found;
    },
    async recentTransfers(email, limit) {
      const mine = transfers.filter((t) => t.fromEmail === email || t.toEmail === email);
      return structuredClone(mine.slice(-limit).reverse());
    },
  };
}
