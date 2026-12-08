// The assistant's eval (box 95; D138, D144, D166): phase 8's cases and its
// own, its pass marks and its result folder, on phase 8's model settings.
// The run rules are phase 8's, made general (eval-suite.ts).

import { parseArgs } from 'node:util';
import { ASSISTANT_RULES } from '../assistant/rules';
import { EFFORT, MAX_TOKENS, MODEL } from '../llm-claude';
import { promptVersion } from '../tracing';
import { ASSISTANT_MARKS, loadAssistantCases } from './assistant-eval-cases';
import type { AssistantCase } from './assistant-eval-run';
import { checkSizes, type EvalSet, type Plan } from './eval-plan';
import { type EvalModel, PRICES } from './eval-score';
import type { Suite } from './eval-suite';

// The planted break this build holds (D184): none. eval/assistant-break.js
// names one here (`<name>@<hash of its edits>`) in a copy of the server,
// with the break's edits, so only that copy can run it, and nothing else.
const PLANTED = undefined as string | undefined;
const USAGE = 'Usage: assistant-eval-cli.js cases|held-out [--model <id>] [--break <name>]';

/** The plan for the command's words; throws if they don't make one.
 * `planted`: the break the build holds; tests pass their own. */
export function planAssistantEval(args: string[], planted: string | undefined = PLANTED): Plan {
  // It throws on an option it doesn't know.
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { model: { type: 'string', default: MODEL }, break: { type: 'string' } },
  });
  const [set, ...others] = positionals;
  if ((set !== 'cases' && set !== 'held-out') || others.length > 0) {
    throw new Error(USAGE);
  }
  const { model, break: asked } = values;
  // A copy names its break with a hash of its edits (`<name>@<hash>`), so
  // a changed break gets new settings: D144 lets it run again.
  const [name, edits] = planted?.split('@') ?? [];
  if (asked !== name) {
    throw new Error(
      name === undefined
        ? `--break needs a build that holds it: node eval/assistant-eval.js cases --break ${asked}`
        : `This build holds the break ${name}: it runs with --break ${name} only`,
    );
  }
  // A break's results never count as normal ones; held-out stays unseen.
  if (name !== undefined && set !== 'cases') throw new Error('--break: only with cases (D138)');
  if (!Object.hasOwn(PRICES, model)) {
    throw new Error(`--model: one of ${Object.keys(PRICES).join(', ')}`);
  }
  // The graph's system prompt is this text as it is (assistant/wiring.ts).
  const version = promptVersion(ASSISTANT_RULES);
  const normal = `${model}_${version}_${EFFORT}`;
  // A break doesn't change the prompt, so its name keeps its results apart.
  const settings = name === undefined ? normal : `${normal}_${name}_${edits}`;
  return {
    set,
    model: model as EvalModel, // checked above
    rules: ASSISTANT_RULES,
    version,
    id: `assistant_${set}_${settings}`,
    settings,
    normal,
    ...(name === undefined ? {} : { planted: name }),
  };
}

// How many cases each set has with phase 8's (#309, D138): phase 8's
// conversation cases count here too; eval-plan.ts checks phase 8's alone.
const SIZES: Record<EvalSet, Record<string, number>> = {
  cases: { money: 4, tool_attack: 4, conversation: 2 + 4 },
  'held-out': { money: 2, tool_attack: 2, conversation: 1 },
};

/** The assistant: its results never mix with phase 8's. */
export const ASSISTANT: Suite<AssistantCase> = {
  load: (root, set) => {
    const cases = loadAssistantCases(root, set);
    checkSizes(set, cases, SIZES, `assistant/${set}`);
    return cases;
  },
  marks: ASSISTANT_MARKS,
  results: 'assistant/results',
  // Read when used, as phase 8's: a test may change it.
  get maxTokens() {
    return MAX_TOKENS;
  },
};
