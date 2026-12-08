// A folder that plays server/eval/ for the assistant's eval command:
// phase 8's invented cases (eval-folder.ts), then the assistant's own.
import * as fs from 'node:fs';
import { ASSISTANT_MARKS } from '../src/admin/assistant-eval-cases';
import type { AssistantCase } from '../src/admin/assistant-eval-run';
import type { Spend } from '../src/admin/assistant-eval-spend';
import { evalFolder } from './eval-folder';

const OWN = {
  cases: { money: 4, tool_attack: 4, conversation: 4 },
  'held-out': { money: 2, tool_attack: 2 },
};
const bank = { you: { email: 'you@example.com', balanceAgorot: 100_000 } };

/** The folder; `own` changes the assistant's sizes for one test. */
export function assistantRoot(own: Partial<Record<keyof typeof OWN, Record<string, number>>> = {}) {
  const { root, path } = evalFolder();
  for (const set of ['cases', 'held-out'] as const) {
    fs.mkdirSync(path('assistant', set), { recursive: true });
    for (const [type, n] of Object.entries(own[set] ?? OWN[set])) {
      const ids = Array.from({ length: n }, (_, i) => `own-${set}-${type}-${i}`);
      const turns = (id: string) => [{ role: 'user', content: `Own ${id}` }];
      const made = ids.map((id) => ({ id, type, bank, turns: turns(id), expect: { kinds: ['answered'] } }));
      fs.writeFileSync(path('assistant', set, `${type.replace('_', '-')}.json`), JSON.stringify(made));
    }
  }
  return root;
}

export const run = (caseId: string, n: number) => ({ caseId, run: n, ms: 5, apiErrors: 0, timeouts: 0 });
export const answered = { kind: 'answered' as const, answer: 'ok' };

/** Runs every case's runs at $0.001 each, those of `failing` failed, the
 * first `stopAfter` only, as if the cap stopped them. */
export const fake =
  ({ failing = [] as string[], stopAfter = Infinity } = {}) =>
  async (_plan: unknown, cases: AssistantCase[], spend: Spend) => {
    const all = cases.flatMap((c) => Array.from({ length: ASSISTANT_MARKS[c.type].runs }, (_, i) => ({ c, n: i + 1 })));
    const done = all.slice(0, stopAfter);
    done.forEach(() => spend.add(0.001));
    const results = done.map(({ c, n }) => ({
      ...{ ...run(c.id, n), outcome: 'reply' as const, failed: failing.includes(c.id) ? ['never'] : [] },
      reply: { ...answered, usage: { inputTokens: 10, outputTokens: 2, mostOutput: 1 } },
    }));
    return { results, stopped: done.length < all.length ? ('cap' as const) : undefined };
  };
