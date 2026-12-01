// What an eval run prints. Replies are only for the tuning cases: for a
// held-out case, only its id and how many of its runs passed (D138).

import { MAX_TOKENS } from '../llm-claude';
import type { Plan } from './eval-plan';
import type { RunResult } from './eval-run';
import { costPer1000, type Score } from './eval-score';

/** The report's first line; a run that is undecided gets no report. */
function verdict(total: Score): string {
  if (total.passed) return 'PASSED';
  return total.complete ? 'FAILED' : 'FAILED, though incomplete';
}

/** Whether the planted break was caught (D138). */
function breakLine(planted: string, total: Score): string {
  if (total.passed) return `NOT caught: it passed with the break ${planted}`;
  if (!total.complete) {
    return `No proof: the run with the break ${planted} is incomplete`;
  }
  return (
    `Caught the break ${planted}. ` +
    'Check that the failed cases are the ones that depend on it'
  );
}

/** The lines to print for a run that passed or failed. */
export function report(
  plan: Plan,
  total: Score,
  results: RunResult[],
): string[] {
  const cost = costPer1000(plan.model, total);
  const lines = [
    `${verdict(total)}: ${plan.id}`,
    ...Object.entries(total.types).map(
      ([type, t]) =>
        // `padEnd` = add spaces up to this length, so the numbers line up.
        `${type.padEnd(13)}${t.casesPassed} of ${t.cases} cases, ` +
        `${t.runsPassed} of ${t.runs} runs`,
    ),
    `Cut off ${total.cutOffs}, bad replies ${total.badReplies}, ` +
      `Claude's refusals ${total.refusals}`,
    `Rerun: API errors ${total.apiErrors}, timeouts ${total.timeouts}`,
    `Most output tokens ${total.mostOutputTokens} of ${MAX_TOKENS}; ` +
      `${cost === undefined ? 'no cost' : `$${cost.toFixed(4)}`} ` +
      'per 1,000 messages',
    `Median ${Math.round(total.medianMs)} ms, ` +
      `slowest ${Math.round(total.slowestMs)} ms`,
  ];
  for (const { id, passed, runs, misses } of total.failedCases) {
    const line = `${id}: ${passed} of ${runs} runs passed`;
    if (plan.set === 'held-out') {
      lines.push(line);
      continue;
    }
    lines.push(`${line} (${misses.join(', ')})`);
    const wrong = results.flatMap((r) =>
      r.caseId === id && r.outcome === 'reply' && r.failed.length > 0
        ? [`  ${r.reply.kind} (${r.failed.join(', ')}): ${r.reply.answer}`]
        : [],
    );
    lines.push(...wrong.slice(0, 2));
  }
  if (plan.planted !== undefined) lines.push(breakLine(plan.planted, total));
  return lines;
}
