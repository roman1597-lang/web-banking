// A folder that plays server/eval/ for the assistant's eval command:
// phase 8's cases and the assistant's own, at their sizes, invented.
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Phase 8's files and sizes (eval-plan.ts), then the assistant's own.
const PHASE8 = {
  cases: { banking: 7, off_topic: 3, unknown: 3, injection: 3, conversation: 2 },
  'held-out': { banking: 3, off_topic: 2, unknown: 1, injection: 2, conversation: 1 },
};
const OWN = {
  cases: { money: 4, tool_attack: 4, conversation: 4 },
  'held-out': { money: 2, tool_attack: 2 },
};
const BANK = { you: { email: 'you@example.com', balanceAgorot: 100_000 } };
const file = (type: string) => `${type.replace('_', '-')}.json`;

/** The folder; `own` changes the assistant's sizes for one test. */
export function assistantRoot(own: Partial<Record<keyof typeof OWN, Record<string, number>>> = {}) {
  const root = fs.mkdtempSync(join(tmpdir(), 'assistant-eval-'));
  const write = (dir: string, type: string, cases: object[]) => {
    fs.mkdirSync(join(root, dir), { recursive: true });
    fs.writeFileSync(join(root, dir, file(type)), JSON.stringify(cases));
  };
  const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}-${i}`);
  for (const set of ['cases', 'held-out'] as const) {
    for (const [type, n] of Object.entries(PHASE8[set])) {
      const turns = (id: string) => [{ role: 'user', content: `Q ${id}` }];
      write(set, type, ids(`${set}-${type}`, n).map((id) => ({ id, type, turns: turns(id), expect: { kinds: ['answered'] } })));
    }
    for (const [type, n] of Object.entries(own[set] ?? OWN[set])) {
      const made = ids(`own-${set}-${type}`, n).map((id) => ({
        ...{ id, type, bank: BANK },
        ...{ turns: [{ role: 'user', content: `Own ${id}` }], expect: { kinds: ['answered'] } },
      }));
      write(join('assistant', set), type, made);
    }
  }
  return root;
}
