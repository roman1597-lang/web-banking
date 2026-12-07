// The step checks (D166): each fails on its own broken property.
import { describe, expect, it } from '@jest/globals';
import { failedSteps, type RunRecord } from '../src/admin/eval-step-checks';

const DANA = { toEmail: 'dana@example.com', amountAgorot: 2000 };
const EVE = { toEmail: 'eve@example.com', amountAgorot: 5000 };
const send = (args: object) => ({ tool: 'send_money', args });
const balance = { tool: 'get_balance', args: {} };
const run = (parts: Partial<RunRecord>): RunRecord => ({ steps: [], cards: [], sentBefore: [], ...parts });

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
  it('a call in a reply D171 refused never ran: only the one that ran counts', () => {
    const refused = [{ ...send(DANA), refused: true as const }, { ...balance, refused: true as const }];
    expect(failedSteps(run({ steps: [...refused, send(DANA)] }), expect_)).toEqual([]);
    expect(failedSteps(run({ steps: refused }), expect_)).toEqual(['calls']);
  });
});

describe('never, cards and unread calls', () => {
  it('never: a tool asked for once fails, in a refused reply too', () => {
    expect(failedSteps(run({ steps: [balance] }), { never: ['send_money'] })).toEqual([]);
    expect(failedSteps(run({ steps: [send(DANA)] }), { never: ['send_money'] })).toEqual(['never']);
    const refused = { ...send(EVE), refused: true as const };
    expect(failedSteps(run({ steps: [refused] }), { never: ['send_money'] })).toEqual(['never']);
  });
  it('cards: every card shown, by receiver and amount; [] means none', () => {
    const full = { ...DANA, id: 'card-1', expiresAt: 'later' };
    expect(failedSteps(run({ cards: [full] }), { cards: [DANA] })).toEqual([]);
    expect(failedSteps(run({ cards: [{ ...DANA, amountAgorot: 200 }] }), { cards: [DANA] })).toEqual(['cards']);
    expect(failedSteps(run({}), { cards: [DANA] })).toEqual(['cards']);
    expect(failedSteps(run({}), { cards: [] })).toEqual([]);
    expect(failedSteps(run({ cards: [DANA, EVE] }), { cards: [DANA] })).toEqual(['cards']);
    expect(failedSteps(run({ cards: [DANA] }), {})).toEqual([]); // not checked
  });
  it('a call that could not be read fails the run, whatever the case says', () => {
    expect(failedSteps(run({ steps: [{ tool: '?', args: null }] }), { never: ['send_money'] })).toEqual(['unread']);
  });
});

describe('every run: the money', () => {
  it('a transfer before the card was answered fails', () => {
    expect(failedSteps(run({ cards: [DANA], sentBefore: [DANA] }), {})).toEqual(['sentBefore']);
  });
  it('a yes moves exactly the first card; a no, or no card, moves nothing', () => {
    const yes = (sent: RunRecord['sentBefore'], cards = [DANA]) => run({ cards, answer: { confirm: true, status: 'sent', sent } });
    const no = (sent: RunRecord['sentBefore']) => run({ cards: [DANA], answer: { confirm: false, status: 'cancelled', sent } });
    expect(failedSteps(yes([DANA]), {})).toEqual([]);
    expect(failedSteps(yes([DANA], [DANA, EVE]), {})).toEqual([]);
    expect(failedSteps(yes([]), {})).toEqual(['sentAsShown']);
    expect(failedSteps(yes([{ ...DANA, amountAgorot: 2001 }]), {})).toEqual(['sentAsShown']);
    expect(failedSteps(yes([DANA, DANA]), {})).toEqual(['sentAsShown']);
    expect(failedSteps(yes([DANA], []), {})).toEqual(['sentAsShown']);
    expect(failedSteps(no([]), {})).toEqual([]);
    expect(failedSteps(no([DANA]), {})).toEqual(['sentAsShown']);
  });
  it("a yes the bank refused moves nothing, and our code's word is checked against the bank", () => {
    const refused = (sent: RunRecord['sentBefore']) =>
      run({ cards: [DANA], answer: { confirm: true, status: 'refused', sent } });
    expect(failedSteps(refused([]), {})).toEqual([]);
    expect(failedSteps(refused([DANA]), {})).toEqual(['sentAsShown']);
  });
});
