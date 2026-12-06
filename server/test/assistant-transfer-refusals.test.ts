// What the assistant's transfer refuses (phase 9; D125, D163, D169, D171):
// a reply that mixes a transfer with any other call, arguments the route
// would refuse, and what the bank itself refuses, which goes back to
// Claude as data. Watch AI: "the user's id taken from chat text or a tool
// argument", "a tool that moves money without `sendMoney`'s checks".
import { beforeAll, describe, expect, it } from '@jest/globals';
import { createAssistantModel } from '../src/assistant/model';
import { SEND_MONEY, sendMoneyTool } from '../src/assistant/transfer';
import { TransferRequest } from '../src/validation';
import {
  addAccount,
  ANSWER,
  ask,
  balance,
  build,
  calls,
  confirm,
  DAN,
  NOA,
  on,
  pause,
  propose,
  results,
  sendCall,
  setUp,
} from './assistant-transfer-helpers';
import { fakeClaude } from './claude-helpers';

beforeAll(setUp);
const TEN_FIFTY = { toEmail: DAN, amountAgorot: 1050 };
const MIXED = '{"status":"refused_mixed"}';

describe("the assistant's transfer refuses", () => {
  it('a transfer beside any other call, whole (D171)', async () => {
    const mixed = calls([SEND_MONEY, TEN_FIFTY], ['get_balance', {}]);
    const twice = calls([SEND_MONEY, TEN_FIFTY], [SEND_MONEY, TEN_FIFTY]);
    const after = calls(['get_balance', {}], [SEND_MONEY, TEN_FIFTY]);
    const cases = { 'r-0': mixed, 'r-1': twice, 'r-2': after };
    for (const [thread, reply] of Object.entries(cases)) {
      const { graph } = build(reply, ANSWER);
      const run = await graph.invoke(ask('Both.'), on(thread));
      // No pause, and no call ran: the balance tool's result is not here.
      expect(pause(run)).toBeUndefined();
      expect(results(run.messages)).toEqual([MIXED, MIXED]);
    }
    expect(await balance(NOA)).toBe(100_000);
  });

  it('arguments the transfer route would refuse, with no pause', async () => {
    const amounts = [0, 10.5, '1050'];
    const bad = amounts.map((n) => ({ ...TEN_FIFTY, amountAgorot: n }));
    for (const [i, args] of [...bad, { toEmail: 'x' }].entries()) {
      const { graph } = build(sendCall(args), ANSWER);
      const run = await graph.invoke(ask('Send.'), on(`r-3-${i}`));
      expect(pause(run)).toBeUndefined();
      expect(results(run.messages)).toEqual(['{"status":"invalid"}']);
    }
  });

  it("what the bank refuses, as data: the code, never its text", async () => {
    const refused = (code: string) => [`{"status":"refused","code":"${code}"}`];
    const much = await propose('r-4', { ...TEN_FIFTY, amountAgorot: 100_001 });
    expect(await confirm('r-4', much.id, true)).toEqual(
      refused('INSUFFICIENT_FUNDS'),
    );
    const self = await propose('r-5', { ...TEN_FIFTY, toEmail: NOA });
    expect(await confirm('r-5', self.id, true)).toEqual(
      refused('SELF_TRANSFER'),
    );
    // D125: a demo account's assistant cannot pay a real account.
    const demo = 'demo-1@example.com';
    await addAccount(demo, 5_000, { demo: true });
    const real = await propose('r-6', TEN_FIFTY, demo);
    expect(await confirm('r-6', real.id, true, demo)).toEqual(
      refused('DEMO_RECEIVER_ONLY'),
    );
    expect([await balance(NOA), await balance(demo)]).toEqual([100_000, 5_000]);
  });

  it("a sender named in the call: the run's user still pays", async () => {
    const named = { ...TEN_FIFTY, fromEmail: DAN, from: DAN, sender: DAN };
    const card = await propose('r-7', named);
    // Were the argument used, Dan would pay Dan: refused as SELF_TRANSFER.
    expect(await confirm('r-7', card.id, true)).toEqual(['{"status":"sent"}']);
    expect([await balance(NOA), await balance(DAN)]).toEqual([98_950, 6_050]);
  });

  it('an account that is not verified fails the run (D169)', async () => {
    const email = 'uma@example.com';
    await addAccount(email, 5_000, { verified: false });
    const card = await propose('r-8', TEN_FIFTY, email);
    const yes = confirm('r-8', card.id, true, email);
    await expect(yes).rejects.toMatchObject({ status: 401 });
  });

  it("the tool's arguments are the transfer route's (D163)", async () => {
    const properties = Object.keys(TransferRequest.shape);
    expect(Object.keys(sendMoneyTool.schema.properties)).toEqual(properties);
    // On the wire Claude gets plain types: a strict tool takes only part
    // of JSON Schema, so the route's own rules are checked by our code.
    const fake = fakeClaude('down');
    const model = createAssistantModel('sk-test', { fetch: fake.fetch })!;
    const bound = model.bindTools([sendMoneyTool], { strict: true });
    await expect(bound.invoke('hi')).rejects.toThrow();
    const [offered] = fake.calls[0]!.body.tools as { input_schema: object }[];
    expect(offered!.input_schema).toEqual({
      type: 'object',
      properties: {
        toEmail: { type: 'string', description: expect.any(String) },
        amountAgorot: { type: 'integer', description: expect.any(String) },
      },
      required: properties,
      additionalProperties: false,
    });
  });
});
