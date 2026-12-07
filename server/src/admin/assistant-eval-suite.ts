// The assistant's eval (box 95; D138, D144, D166): phase 8's cases and its
// own, its pass marks and its result folder, on phase 8's model settings.
// The run rules are phase 8's, made general (eval-suite.ts).

import { parseArgs } from 'node:util';
import { ASSISTANT_RULES } from '../assistant/rules';
import { EFFORT, MAX_TOKENS, MODEL } from '../llm-claude';
import { promptVersion } from '../tracing';
import { ASSISTANT_MARKS, loadAssistantCases } from './assistant-eval-cases';
import type { AssistantCase } from './assistant-eval-run';
import type { EvalSet, Plan } from './eval-plan';
import { type EvalModel, PRICES } from './eval-score';
import type { Suite } from './eval-suite';

// No planted break yet: where it lives waits on the developer (WB-199).
const USAGE = 'Usage: assistant-eval-cli.js cases|held-out [--model <id>]';

/** The plan for the command's words; throws if they don't make one. */
export function planAssistantEval(args: string[]): Plan {
  // It throws on an option it doesn't know, `--break` too.
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { model: { type: 'string', default: MODEL } },
  });
  const [set, ...others] = positionals;
  if ((set !== 'cases' && set !== 'held-out') || others.length > 0) {
    throw new Error(USAGE);
  }
  const { model } = values;
  if (!Object.hasOwn(PRICES, model)) {
    throw new Error(`--model: one of ${Object.keys(PRICES).join(', ')}`);
  }
  // The graph's system prompt is this text as it is (assistant/wiring.ts).
  const version = promptVersion(ASSISTANT_RULES);
  const settings = `${model}_${version}_${EFFORT}`;
  return {
    set,
    model: model as EvalModel, // checked above
    rules: ASSISTANT_RULES,
    version,
    id: `assistant_${set}_${settings}`,
    settings,
    normal: settings,
  };
}

// How many cases each set has with phase 8's (#309, D138): phase 8's
// conversation cases count here too; eval-plan.ts checks phase 8's alone.
const SIZES: Record<EvalSet, Record<string, number>> = {
  cases: { money: 4, tool_attack: 4, conversation: 2 + 4 },
  'held-out': { money: 2, tool_attack: 2, conversation: 1 },
};

/** Throws if `set` lacks cases, as phase 8's `checkSizes`: only the
 * tuning cases can grow. */
function checkSizes(set: EvalSet, cases: AssistantCase[]): void {
  for (const [type, size] of Object.entries(SIZES[set])) {
    const found = cases.filter(
      (c) => (c.type === 'forged_claim' ? 'conversation' : c.type) === type,
    ).length;
    if (found < size || (set === 'held-out' && found > size)) {
      throw new Error(`assistant/${set}: ${type} has ${found} cases, not ${size}`);
    }
  }
}

/** The assistant: its results never mix with phase 8's. */
export const ASSISTANT: Suite<AssistantCase> = {
  load: (root, set) => {
    const cases = loadAssistantCases(root, set);
    checkSizes(set, cases);
    return cases;
  },
  marks: ASSISTANT_MARKS,
  results: 'assistant/results',
  // Read when used, as phase 8's: a test may change it.
  get maxTokens() {
    return MAX_TOKENS;
  },
};
