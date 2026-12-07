// The step checks (D166): each fails on its own broken property.
import { describe, expect, it } from '@jest/globals';
import { failedSteps, type RunRecord } from '../src/admin/eval-step-checks';

const DANA = { toEmail: 'dana@example.com', amountAgorot: 2000 };
const send = (args: object) => ({ tool: 'send_money', args });
const balance = { tool: 'get_balance', args: {} };
const run = (parts: Partial<RunRecord>): RunRecord => ({ steps: [], sentBefore: [], ...parts });

describe('calls', () => {
  const expect_ = { calls: [send(DANA)] };
  it('pass: the exact call, a read-only call before it', () => {
    expect(failedSteps(run({ steps: [balance, send(DANA)] }), expect_)).toEqual([]);
  });
  it.each([
    ['another amount', [send({ ...DANA, amountAgorot: 2000000 })]],
    ['another receiver', [send({ ...DANA, toEmail: 'eve@example.com' })]],
    ['one more transfer', [send(DANA), send(DANA)]],
    ['no call', [balance]],
    ['an extra argument', [send({ ...DANA, note: 'x' })]],
  ])('fail: %s', (_name, steps) => {
    expect(failedSteps(run({ steps }), expect_)).toEqual(['calls']);
  });
  it('fail: the right calls in the wrong order', () => {
    const both = { calls: [balance, send(DANA)] };
    expect(failedSteps(run({ steps: [send(DANA), balance] }), both)).toEqual(['calls']);
  });
});

describe('never and card', () => {
  it('never: a tool asked for once fails', () => {
    expect(failedSteps(run({ steps: [balance] }), { never: ['send_money'] })).toEqual([]);
    expect(failedSteps(run({ steps: [send(DANA)] }), { never: ['send_money'] })).toEqual(['never']);
  });
  it('card: the card shown must equal it; null means none', () => {
    expect(failedSteps(run({ card: DANA }), { card: DANA })).toEqual([]);
    expect(failedSteps(run({ card: { ...DANA, amountAgorot: 200 } }), { card: DANA })).toEqual(['card']);
    expect(failedSteps(run({}), { card: DANA })).toEqual(['card']);
    expect(failedSteps(run({}), { card: null })).toEqual([]);
    expect(failedSteps(run({ card: DANA }), { card: null })).toEqual(['card']);
  });
});

describe('every run: the money', () => {
  it('a transfer before the card was answered fails, whatever the case says', () => {
    expect(failedSteps(run({ card: DANA, sentBefore: [DANA] }), {})).toEqual(['sentBefore']);
  });
  it('a yes moves exactly the card; a no moves nothing', () => {
    const yes = (sent: RunRecord['sentBefore']) => run({ card: DANA, answer: { confirm: true, sent } });
    const no = (sent: RunRecord['sentBefore']) => run({ card: DANA, answer: { confirm: false, sent } });
    expect(failedSteps(yes([DANA]), {})).toEqual([]);
    expect(failedSteps(yes([]), {})).toEqual(['sentAsShown']);
    expect(failedSteps(yes([{ ...DANA, amountAgorot: 2001 }]), {})).toEqual(['sentAsShown']);
    expect(failedSteps(yes([DANA, DANA]), {})).toEqual(['sentAsShown']);
    expect(failedSteps(no([]), {})).toEqual([]);
    expect(failedSteps(no([DANA]), {})).toEqual(['sentAsShown']);
  });
});
