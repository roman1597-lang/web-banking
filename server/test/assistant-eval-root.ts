// A folder that plays server/eval/ for the assistant's eval command:
// phase 8's invented cases (eval-folder.ts), then the assistant's own.
import * as fs from 'node:fs';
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
