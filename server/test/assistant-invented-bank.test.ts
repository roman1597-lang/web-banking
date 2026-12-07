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
const SENT = { status: 'sent' };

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
    // Asked before the card (D175): no account, so no card either.
    const asked = (email: string) => bank.receiver(INVENTED_USER, email);
    expect(await asked(to.toEmail)).toBe('RECEIVER_NOT_FOUND');
    expect(await asked('payroll@example.com')).toBeNull();
    const { balanceAgorot, transactions } = await bank.read(INVENTED_USER);
    expect(balanceAgorot).toBe(START);
    expect(transactions).toHaveLength(3);
    // A refused key is not paid: a later yes cannot replay it as sent,
    // and the key still pays a receiver that exists.
    expect(await bank.paid(INVENTED_USER, 'k1', to)).toBe(false);
    const dan = { toEmail: 'dan@example.com', amountAgorot: 10_000 };
    expect(await bank.pay(INVENTED_USER, dan, 'k1')).toEqual(SENT);
  });

  it('checks the receiver before the money, as the store does', async () => {
    const bank = inventedBank(now);
    const to = { toEmail: 'nobody@example.org', amountAgorot: START + 1 };
    const refused = { status: 'refused', code: 'RECEIVER_NOT_FOUND' };
    expect(await bank.pay(INVENTED_USER, to, 'k1')).toEqual(refused);
  });

  it('refuses the user\'s own address, as the real bank does', async () => {
    const bank = inventedBank(now);
    const to = { toEmail: INVENTED_USER, amountAgorot: 100 };
    const refused = { status: 'refused', code: 'SELF_TRANSFER' };
    expect(await bank.pay(INVENTED_USER, to, 'k1')).toEqual(refused);
    expect((await bank.read(INVENTED_USER)).balanceAgorot).toBe(START);
    // Before the replay check, as `sendMoney` runs before the store.
    const dan = { toEmail: 'dan@example.com', amountAgorot: 100 };
    expect(await bank.pay(INVENTED_USER, dan, 'k2')).toEqual(SENT);
    expect(await bank.pay(INVENTED_USER, to, 'k2')).toEqual(refused);
  });

  it('refuses a paid key reused for another transfer', async () => {
    const bank = inventedBank(now);
    const dan = { toEmail: 'dan@example.com', amountAgorot: 100 };
    const sent = { status: 'sent' };
    expect(await bank.pay(INVENTED_USER, dan, 'k1')).toEqual(sent);
    expect(await bank.pay(INVENTED_USER, dan, 'k1')).toEqual(sent); // replay
    const reused = { status: 'refused', code: 'IDEMPOTENCY_KEY_REUSED' };
    const payroll = { ...dan, toEmail: 'payroll@example.com' };
    expect(await bank.pay(INVENTED_USER, payroll, 'k1')).toEqual(reused);
    const more = { ...dan, amountAgorot: 200 };
    expect(await bank.pay(INVENTED_USER, more, 'k1')).toEqual(reused);
    expect((await bank.read(INVENTED_USER)).balanceAgorot).toBe(START - 100);
  });
});
