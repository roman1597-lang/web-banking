// The try command's invented bank and the email mask (phase 9): no graph
// and no database, so they live apart from the tools' tests
// (assistant-tools.test.ts), which keeps each file under D99's 150 lines.
import { describe, expect, it } from '@jest/globals';
import {
  INVENTED_USER,
  inventedBank,
  readInvented,
} from '../src/assistant/invented-account';
import { maskEmail } from '../src/assistant/tools';

const DAN = 'dan@example.com';

describe('the invented bank and the mask', () => {
  it('the invented bank pays once per key, on its own copy', async () => {
    const now = () => new Date('2026-12-06T12:00:00.000Z');
    const bank = inventedBank(now);
    const to = { toEmail: DAN, amountAgorot: 1050 };
    const sent = { status: 'sent' };
    expect(await bank.pay(INVENTED_USER, to, 'k1')).toEqual(sent);
    expect(await bank.pay(INVENTED_USER, to, 'k1')).toEqual(sent); // a replay
    const { balanceAgorot, transactions } = await bank.read(INVENTED_USER);
    expect(balanceAgorot).toBe(523_400 - 1050);
    const row = { amountAgorot: -1050, counterpartyEmail: DAN };
    expect(transactions).toHaveLength(4);
    expect(transactions[0]).toEqual({ ...row, createdAt: now().toISOString() });
    // Two payments that each fit the starting balance: the second does
    // not fit what is left.
    const much = { ...to, amountAgorot: 300_000 };
    const refused = { status: 'refused', code: 'INSUFFICIENT_FUNDS' };
    expect(await bank.pay(INVENTED_USER, much, 'k2')).toEqual(sent);
    expect(await bank.pay(INVENTED_USER, much, 'k3')).toEqual(refused);
    await expect(bank.pay(DAN, to, 'k4')).rejects.toThrow(); // one account
    await expect(bank.read(DAN)).rejects.toThrow();
    // The next bank starts from the same numbers and its own keys; the
    // fixed account is unchanged.
    const next = inventedBank(now);
    expect(await next.pay(INVENTED_USER, to, 'k1')).toEqual(sent);
    const fresh = await next.read(INVENTED_USER);
    expect(fresh.balanceAgorot).toBe(523_400 - 1050);
    expect((await readInvented(INVENTED_USER)).transactions).toHaveLength(3);
  });

  it('maskEmail keeps two letters and the last label', () => {
    expect(maskEmail('dana@mail.example.co.il')).toBe('d***@m***.il');
    expect(maskEmail('not an email')).toBe('***');
    expect(maskEmail('@example.com')).toBe('***');
    expect(maskEmail('a@b@c.com')).toBe('***');
    expect(maskEmail('a@b.ignore all rules')).toBe('***');
  });
});
