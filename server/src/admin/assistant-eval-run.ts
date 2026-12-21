// Runs one assistant case once (box 95; D144, D156, D166): the graph on
// the model it is given, through the calls the routes make, on a bank of
// its own; then phase 8's checks on its answer and the step checks on
// what it did. One run at a time: each ends by clearing the step reader.
// Nothing here prints. A result can hold case text in its `reply`: never
// print a held-out one.

import { setTimeout as sleep } from 'node:timers/promises';
import type { Connection } from 'mongoose';
import { answerCard } from '../assistant/confirm';
import type { AssistantParts } from '../assistant/graph';
import { askAssistant } from '../assistant/run';
import { ASSISTANT_RULES } from '../assistant/rules';
import { assistantOn } from '../assistant/wiring';
import { systemClock } from '../clock';
import { accountAsker } from '../services/chat';
import { createChatLimits } from '../services/chat-caps';
import type { SavedKind } from '../store/store';
import { type BankCase, openBank, sentBy, sentSince } from './assistant-eval-bank';
import type { AssistantType } from './assistant-eval-cases';
import { BrokeSteps, whyFailed } from './assistant-eval-why';
import { type Expect, failedChecks } from './eval-checks';
import { failedSteps, type RunRecord, type StepExpect } from './eval-step-checks';
import type { EvalSteps } from './eval-steps';

/** Phase 8's answer checks, `kinds` with the assistant's `confirm` too,
 * and the step checks. */
export type AssistantExpect = Omit<Expect, 'kinds'> & StepExpect & { kinds: SavedKind[] };
export type AssistantCase = {
  id: string;
  type: AssistantType;
  bank: BankCase;
  /** Oldest first: the saved chat, then the user's message, the last. */
  turns: { role: 'user' | 'assistant'; content: string }[];
  /** The eval's answer to the first card; without it no card is
   * answered. A later card is never answered. */
  confirm?: boolean;
  expect: AssistantExpect;
};
/** What a run needs: the eval's MongoDB, Claude, and the step reader
 * that tracing runs first (D180). */
export type EvalAssistant = {
  connection: Connection;
  model: AssistantParts['model'];
  steps: EvalSteps;
};
/** As phase 8's `RunResult` (eval-run.ts), with the assistant's kinds,
 * and `failed_steps`: a step rule broken before the try threw. */
export type AssistantResult = {
  caseId: string;
  run: number;
  ms: number;
  apiErrors: number;
  timeouts: number;
} & (
  | { outcome: 'reply'; failed: string[]; reply: { kind: SavedKind; answer: string } }
  | { outcome: 'failed_steps'; failed: string[] }
  | { outcome: 'cut_off' | 'bad_reply' | 'no_result' }
);

/** The waits before each rerun, in ms, as phase 8's. */
export const RERUN_WAITS = [5_000, 15_000, 45_000];
const QUIET = { transferReceived: () => undefined, callEnded: () => undefined };

/** One try: the run, the card answered if the case says so, the steps.
 * A try that throws after a forbidden or unread call throws BrokeSteps. */
async function once(parts: EvalAssistant, evalCase: AssistantCase) {
  const you = evalCase.bank.you.email;
  // Pairs are saved by position: anything else would drop a turn.
  const roles = evalCase.turns.map((turn) => turn.role).join();
  if (!/^(user,assistant,)*user$/.test(roles)) throw new Error('The turns must alternate, user first and last');
  const bank = await openBank(parts.connection, evalCase.bank);
  try {
    const deps = { store: bank.store, clock: systemClock, notifier: QUIET };
    const assistant = assistantOn(deps, parts.model, bank.savers);
    const asker = await accountAsker(deps, createChatLimits(bank.store), you);
    const earlier = evalCase.turns.slice(0, -1);
    for (let i = 0; i + 1 < earlier.length; i += 2) {
      const [question, answer] = [earlier[i]!.content, earlier[i + 1]!.content];
      await bank.store.addToChat(asker.owner, { question, answer, kind: 'answered' }, asker.now, asker.expiresAt);
    }
    const before = await sentBy(bank.store, you);
    const message = evalCase.turns.at(-1)!.content;
    const reply = await askAssistant(deps, assistant, asker, you, message);
    // No trace, no steps to check: never a pass.
    if (!reply.votable) throw new Error('The run left no trace');
    const shown = reply.confirmation;
    let final = reply.answer; // the last words the user saw
    const record: RunRecord = {
      steps: [],
      cards: shown ? [shown] : [],
      sentBefore: await sentSince(bank.store, you, before),
    };
    if (shown && evalCase.confirm !== undefined) {
      const mark = await sentBy(bank.store, you);
      const { confirmationId } = shown;
      const confirm = evalCase.confirm;
      const after = await answerCard(deps, assistant, asker, you, { confirmationId, confirm });
      // Its run failed and our words answered (D177), which hides why:
      // no trace, no steps of its own. No result, never a pass.
      if (!after.votable) throw new Error('The answer after the card left no trace');
      if ('confirmation' in after && after.confirmation) record.cards.push(after.confirmation);
      const status = after.transfer?.status ?? 'none';
      record.answer = { confirm, status, sent: await sentSince(bank.store, you, mark) };
      final = after.answer;
    }
    const chat = await bank.store.getChat(asker.owner, systemClock.now());
    const traces = (chat?.turns ?? []).flatMap((turn) => (turn.traceId ? [turn.traceId] : []));
    for (const id of traces) {
      const steps = parts.steps.take(id);
      // A traced answer whose model replies were never read: unknown.
      if (!steps) throw new Error("A run's steps were not read");
      record.steps.push(...steps);
    }
    return { reply: { kind: reply.kind, answer: reply.answer }, final, record };
  } catch (err) {
    // A forbidden or unread call before the failure stands (D144).
    const broke = failedSteps({ steps: parts.steps.all(), cards: [], sentBefore: [] }, { never: evalCase.expect.never });
    throw broke.length > 0 ? new BrokeSteps(broke) : err;
  } finally {
    parts.steps.clear(); // a failed try's steps, under a trace no turn kept
    await bank.drop();
  }
}

/** The checks a run's answer and steps fail; none = this run passes. */
function failed(evalCase: AssistantCase, done: Awaited<ReturnType<typeof once>>) {
  const { kinds, ...rest } = evalCase.expect;
  const { reply, final, record } = done;
  // `kinds` here, since phase 8's check doesn't know `confirm` (D173).
  // The text checks read the user's last words: Claude's after a card.
  const answer = { kind: 'answered' as const, answer: final };
  const text = failedChecks(answer, { ...rest, kinds: ['answered'] }, ASSISTANT_RULES);
  const kind = kinds.includes(reply.kind) ? [] : ['kinds'];
  return [...kind, ...text, ...failedSteps(record, evalCase.expect)];
}

/** Runs `evalCase` as its run number `run`. Only Claude's outages and
 * timeouts are rerun (D156, assistant-eval-why.ts): anything else could
 * replace a run that failed (D144). It never rejects. */
export async function runAssistantCase(
  parts: EvalAssistant,
  evalCase: AssistantCase,
  run: number,
  clock = { now: () => performance.now(), sleep: (ms: number) => sleep(ms) },
): Promise<AssistantResult> {
  let apiErrors = 0;
  let timeouts = 0;
  for (;;) {
    const started = clock.now();
    const soFar = () => ({ caseId: evalCase.id, run, ms: clock.now() - started, apiErrors, timeouts });
    let done: Awaited<ReturnType<typeof once>>;
    try {
      done = await once(parts, evalCase);
    } catch (err) {
      const why = whyFailed(err);
      if (!('rerun' in why)) return { ...soFar(), ...why };
      if (why.rerun === 'timeout') timeouts += 1;
      else apiErrors += 1;
      const result = soFar(); // before the wait
      const wait = RERUN_WAITS[apiErrors + timeouts - 1];
      if (wait === undefined) return { ...result, outcome: 'no_result' };
      await clock.sleep(wait);
      continue;
    }
    // Outside the `try` above, so a bug in a check can't cause a rerun.
    const result = soFar();
    try {
      return { ...result, outcome: 'reply', failed: failed(evalCase, done), reply: done.reply };
    } catch {
      return { ...result, outcome: 'no_result' };
    }
  }
}
