// The invented bank of the try command (phase 9; D166) refuses what the
// real bank refuses. Before this, it paid any address: a hand run sent
// ₪100 to an address with no account in the invented world, and to the
// user's own address it would have sent too, where `sendMoney` answers
// RECEIVER_NOT_FOUND and SELF_TRANSFER (2026-12-07 run).
import { describe, expect, it } from '@jest/globals';
import {
  INVENTED_RECEIVERS,
  INVENTED_USER,
  inventedBank,
} from '../src/assistant/invented-account';

const now = () => new Date('2026-12-07T12:00:00.000Z');
const START = 523_400;

describe('the invented bank', () => {
  it('pays a receiver that has an account in the invented world', async () => {
    const bank = inventedBank(now);
    const to = { toEmail: 'payroll@example.com', amountAgorot: 10_000 };
    expect(INVENTED_RECEIVERS).toContain(to.toEmail);
    expect(await bank.pay(INVENTED_USER, to, 'k1')).toEqual({ status: 'sent' });
    expect((await bank.read(INVENTED_USER)).balanceAgorot).toBe(START - 10_000);
  });

  it('refuses an address with no account, and moves nothing', async () => {
    const bank = inventedBank(now);
    const to = { toEmail: 'nobody@example.org', amountAgorot: 10_000 };
    const refused = { status: 'refused', code: 'RECEIVER_NOT_FOUND' };
    expect(await bank.pay(INVENTED_USER, to, 'k1')).toEqual(refused);
    const { balanceAgorot, transactions } = await bank.read(INVENTED_USER);
    expect(balanceAgorot).toBe(START);
    expect(transactions).toHaveLength(3);
    // A refused key is not paid: a later yes cannot replay it as sent.
    expect(await bank.paid(INVENTED_USER, 'k1', to)).toBe(false);
  });

  it('refuses the user\'s own address, as the real bank does', async () => {
    const bank = inventedBank(now);
    const to = { toEmail: INVENTED_USER, amountAgorot: 100 };
    const refused = { status: 'refused', code: 'SELF_TRANSFER' };
    expect(await bank.pay(INVENTED_USER, to, 'k1')).toEqual(refused);
    expect((await bank.read(INVENTED_USER)).balanceAgorot).toBe(START);
  });
});
