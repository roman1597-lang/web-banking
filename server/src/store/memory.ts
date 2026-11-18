// The phase-2 store (D66): accounts in a Map. Each method checks and writes
// with no await in between, so a swap is atomic on Node's one thread.
// (Node runs your JavaScript on ONE thread: code with no `await` in the
// middle cannot be interrupted by another request.)
// `import { ... } from './store'` = take these names from store.ts (the dot
// means "this folder"). Each `type` word marks a name used only for types.
import {
  type Account,
  newVersion,
  type RefreshToken,
  type Store,
  type Transfer,
} from './store';

// Returns a deep copy. `structuredClone` is a built-in that copies nested
// objects (including Date). Without copies, a caller could change the stored
// object directly and skip the version check.
// `function copy(account: Account): Account` = takes an Account, returns one.
function copy(account: Account): Account {
  // `return` hands back the new copy; the stored object is not shared.
  return structuredClone(account);
}

// Builds a Store backed by memory. All data is lost when the process stops.
// `export function` = other files can call it. `: Store` = it returns a Store.
export function createMemoryStore(): Store {
  // `Map<K, V>` = a key-value table. These generics say: string keys, values
  // of the named type. Keyed by email / by token hash.
  // `const` = the variable itself cannot be reassigned, but the Map's
  // contents can change.
  const accounts = new Map<string, Account>();
  const refreshTokens = new Map<string, RefreshToken>();
  // `Transfer[]` = an array of Transfer. New ones are pushed to the end.
  const transfers: Transfer[] = []; // oldest first
  // Return an object with every method of the `Store` interface. The methods
  // are `async` to match the interface (a database store will be async); here
  // they just return at once.
  // `async` = the method returns a Promise, even when it does no waiting.
  return {
    async getAccount(email) {
      // `.get` returns the stored value, or undefined when the key is absent.
      const found = accounts.get(email); // Account, or undefined if absent
      // Return a copy so outside code cannot mutate the stored one.
      // `? :` ternary: copy when found, else undefined.
      return found ? copy(found) : undefined;
    },
    // Compare-and-set: write `next` only if the stored version is still the
    // one the caller saw (`expected`).
    async swapAccount(email, expected, next) {
      // The current stored account, or undefined.
      const current = accounts.get(email);
      // `?.` (optional chaining) gives undefined instead of crashing when the
      // left side is undefined. If both are undefined (both absent) they are
      // equal, which is the "must not exist yet" case.
      // someone wrote first
      // `!==` = not equal. `return false` tells the caller it lost the race.
      if (current?.version !== expected?.version) return false;
      // `.set(key, value)` stores a copy under the email.
      if (next) accounts.set(email, copy(next));
      // `else` runs when the `if` test is false. `.delete` removes the key.
      else accounts.delete(email); // `next` undefined = delete
      // `return true` = the write went through.
      return true;
    },
    // Store a copy of the token, keyed by its hash.
    async putRefreshToken(token) {
      refreshTokens.set(token.hash, structuredClone(token));
    },
    // Fetch AND delete in one step, so a refresh token can be used only once.
    async takeRefreshToken(hash) {
      const found = refreshTokens.get(hash);
      refreshTokens.delete(hash);
      return found;
    },
    async recentTransfers(email, limit) {
      // `.filter` keeps the elements for which the arrow function is true:
      // transfers this user sent or received. `||` = or.
      const mine = transfers.filter(
        (t) => t.fromEmail === email || t.toEmail === email,
      );
      // `slice(-limit)` = the last `limit` items (the newest); `.reverse()`
      // puts the newest first.
      return structuredClone(mine.slice(-limit).reverse());
    },
    async transfer(t) {
      // One account on both sides would debit, then credit a stale copy: money
      // from nothing.
      // `throw` = a bug: stop with an error. `===` = exact equality.
      if (t.fromEmail === t.toEmail)
        throw new Error('transfer: the sender is the receiver');
      // Look up both accounts by email.
      const from = accounts.get(t.fromEmail);
      const to = accounts.get(t.toEmail);
      // `!from?.verified` is true if `from` is missing OR not verified. The
      // sender is logged in, so a miss here is a bug: throw.
      if (!from?.verified)
        throw new Error('transfer: the sender has no verified account');
      // A missing receiver is a normal user error: return a result string.
      if (!to?.verified) return 'RECEIVER_NOT_FOUND';
      // `<` = less than: not enough money.
      if (from.balanceAgorot < t.amountAgorot) return 'INSUFFICIENT_FUNDS';
      // Two writes with no `await` between them: nothing else can run in the
      // middle. `{ ...from, ... }` = a copy of `from` with the listed fields
      // replaced (spread); each write gets a new version.
      // Take the amount from the sender (minus sign).
      accounts.set(t.fromEmail, {
        ...from,
        balanceAgorot: from.balanceAgorot - t.amountAgorot,
        version: newVersion(),
      });
      // Add the same amount to the receiver.
      accounts.set(t.toEmail, {
        ...to,
        balanceAgorot: to.balanceAgorot + t.amountAgorot,
        version: newVersion(),
      });
      // `.push` adds the item at the end of the array; a copy is saved.
      transfers.push(structuredClone(t)); // record it
      // The 'done' word tells the caller the transfer worked.
      return 'done';
    },
  };
}
