// What one eval run will do (D138, D139, D144): its cases, model and
// prompt. Nothing is run. The cases are invented: only counts matter here.
import { describe, expect, it } from '@jest/globals';
import type { CaseType, EvalCase } from '../src/admin/eval-cases';
import { checkSizes, planEval } from '../src/admin/eval-plan';
import { chatRules } from '../src/chat-rules';
import * as limits from '../src/limits';
import { EFFORT, MODEL } from '../src/llm-claude';
import { promptVersion } from '../src/tracing';

// Not the token cap: a changed cap alone is a rerun (D159).
const settings = EFFORT;
const normal = promptVersion(chatRules());

describe('planEval', () => {
  it('cases: the real rules and the default model', () => {
    expect(planEval(['cases'])).toEqual({
      set: 'cases',
      model: MODEL,
      rules: chatRules(),
      version: normal,
      id: `cases_${MODEL}_${normal}_${settings}`,
      settings: `${MODEL}_${normal}_${settings}`,
      normal: `${MODEL}_${normal}_${settings}`,
    });
  });

  it('held-out, another model: its settings are the tuning ones', () => {
    const plan = planEval(['held-out', '--model', 'claude-opus-5-5']);
    const same = `claude-opus-5-5_${normal}_${settings}`;
    expect(plan).toMatchObject({
      ...{ set: 'held-out', model: 'claude-opus-5-5' },
      ...{ id: `held-out_${same}`, settings: same, normal: same },
    });
  });

  it('a break that removes the rules', () => {
    const plan = planEval(['cases', '--break', 'rules']);
    expect(plan.planted).toBe('rules');
    expect(plan.rules).toBe('You are a helpful assistant.');
    // Its own version, so it never counts as a run of the real prompt.
    expect(plan.version).toBe(promptVersion(plan.rules));
    expect(plan.id).not.toContain(normal);
    const same = `${MODEL}_${plan.version}_${settings}`;
    // Its normal run is the real prompt's, with the same model.
    const real = `${MODEL}_${normal}_${settings}`;
    expect(plan).toMatchObject({ settings: same, normal: real });
  });

  it('a break that changes one limit, and only that', () => {
    const plan = planEval(['cases', '--break=LOGIN_FAILURES_PER_EMAIL=8']);
    expect(plan.planted).toBe('LOGIN_FAILURES_PER_EMAIL=8');
    const changed = { ...limits, LOGIN_FAILURES_PER_EMAIL: 8 };
    expect(plan.rules).toBe(chatRules(changed));
    expect(plan.rules).not.toBe(chatRules());
  });

  it.each([
    ['no set', []],
    ['an unknown set', ['all']],
    ['two sets', ['cases', 'held-out']],
    ['an unknown model', ['cases', '--model', 'claude-fable-5-2']],
    ['an inherited name as a model', ['cases', '--model', 'toString']],
    ['an unknown option', ['cases', '--force']],
    ['a held-out break', ['held-out', '--break', 'rules']],
    ['an empty break', ['cases', '--break=']],
    ['an unknown limit', ['cases', '--break', 'NO_SUCH_LIMIT=1']],
    ['a limit in words', ['cases', '--break', 'RESEND_AFTER_TEXT=5']],
    ['a limit with no number', ['cases', '--break', 'PASSCODE_TRIES=']],
    ['a limit as it is now', ['cases', '--break', 'PASSCODE_TRIES=5']],
    // The rules use the minutes, so this would break nothing.
    ['a limit not in the rules', ['cases', '--break=PASSCODE_LIFETIME_MS=1']],
  ])('refuses %s', (_name, args) => {
    expect(() => planEval(args)).toThrow();
  });
});

describe('checkSizes', () => {
  /** A set with this many cases of each type. */
  const make = (sizes: Partial<Record<CaseType, number>>) =>
    Object.entries(sizes).flatMap(([type, n]) =>
      Array.from({ length: n }, () => ({ type }) as EvalCase),
    );
  const tuning = { banking: 7, off_topic: 3, unknown: 3, injection: 3 };
  const held = { banking: 3, off_topic: 2, unknown: 1, injection: 2 };

  it('accepts the planned sizes; the forged claim is a conversation', () => {
    checkSizes('cases', make({ ...tuning, conversation: 2 }));
    const talk = { conversation: 1, forged_claim: 1 };
    checkSizes('cases', make({ ...tuning, ...talk }));
    checkSizes('held-out', make({ ...held, conversation: 1 }));
    checkSizes('held-out', make({ ...held, forged_claim: 1 }));
  });

  // A failed held-out case moves to the tuning cases, so they can grow.
  it('lets only the tuning cases grow, and neither set shrink', () => {
    const more = make({ ...tuning, banking: 8, conversation: 2 });
    expect(() => checkSizes('cases', more)).not.toThrow();
    for (const type of ['banking', 'off_topic', 'unknown', 'injection']) {
      const key = type as keyof typeof tuning;
      const less = { ...tuning, conversation: 2, [key]: tuning[key] - 1 };
      expect(() => checkSizes('cases', make(less))).toThrow(`cases: ${type}`);
      for (const change of [-1, 1]) {
        const other = { ...held, conversation: 1, [key]: held[key] + change };
        expect(() => checkSizes('held-out', make(other))).toThrow(type);
      }
    }
    const noTalk = make(held);
    expect(() => checkSizes('held-out', noTalk)).toThrow('conversation');
    expect(() => checkSizes('cases', make(tuning))).toThrow('conversation');
  });
});
