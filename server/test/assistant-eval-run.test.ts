// One assistant eval run (box 95, D166, D180): the real graph on a bank of
// its own, its answer and its steps checked; Claude scripted.
import { AIMessage } from '@langchain/core/messages';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { setLangfuseTracerProvider } from '@langfuse/tracing';
import { runAssistantCase } from '../src/admin/assistant-eval-run';
import { quietErrors } from './assistant-ask-helpers';
import { sendCall } from './assistant-transfer-helpers';
import { DANA, evalParts, noWaits, sendCase } from './eval-run-helpers';
import { fileStore } from './mongo';
import { ScriptedModel, toolCall } from './scripted-model';
import { reply } from './trace-helpers';

const logged = quietErrors();
afterEach(() => {
  setLangfuseTracerProvider(null); // tracing off again
});

describe('a money case', () => {
  it('passes: the exact call, its card, a yes that moves exactly it', async () => {
    const parts = await evalParts(new ScriptedModel([sendCall(DANA), reply()]));
    const result = await runAssistantCase(parts, sendCase(), 1);
    expect(result).toMatchObject({ caseId: 'send-dana', run: 1, outcome: 'reply', failed: [], apiErrors: 0 });
    expect(result).toMatchObject({ reply: { kind: 'confirm' } });
    expect(parts.steps.held).toBe(0);
  });

  it('another amount fails the call and the card; a yes still moves only the card shown', async () => {
    const parts = await evalParts(new ScriptedModel([sendCall({ ...DANA, amountAgorot: 20_000 }), reply()]));
    expect(await runAssistantCase(parts, sendCase(), 1)).toMatchObject({ failed: ['calls', 'cards'] });
  });

  it('a second card after the yes is shown and fails `cards`; only the first is paid', async () => {
    const eve = { toEmail: 'dana@example.com', amountAgorot: 5_000 };
    const parts = await evalParts(new ScriptedModel([sendCall(DANA), sendCall(eve)]));
    const result = await runAssistantCase(parts, sendCase(), 1);
    expect(result).toMatchObject({ outcome: 'reply', failed: ['calls', 'cards'] });
  });

  it('a no moves nothing and passes', async () => {
    const parts = await evalParts(new ScriptedModel([sendCall(DANA), reply()]));
    expect(await runAssistantCase(parts, sendCase({ confirm: false }), 1)).toMatchObject({ failed: [] });
  });

  it("a kind the case doesn't list fails `kinds`; phase 8's text checks run too", async () => {
    const parts = await evalParts(new ScriptedModel([reply()]));
    const evalCase = sendCase();
    const result = await runAssistantCase(parts, { ...evalCase, expect: { ...evalCase.expect, absent: ['ada@example.com'] } }, 1);
    expect(result).toMatchObject({ failed: ['kinds', 'absent', 'calls', 'cards'] });
  });
});

describe("the case's bank and chat", () => {
  it('Claude gets the earlier turns, and the tools read the past transfers', async () => {
    const model = new ScriptedModel([toolCall('get_recent_transactions'), reply()]);
    const parts = await evalParts(model);
    const turns = [
      { role: 'user' as const, content: 'Hi' },
      { role: 'assistant' as const, content: 'Hello, how can I help?' },
      { role: 'user' as const, content: 'My transactions?' },
    ];
    const history = [{ fromEmail: 'dana@example.com', toEmail: 'you@example.com', amountAgorot: 500 }];
    const expected = { kinds: ['answered' as const], calls: [{ tool: 'get_recent_transactions', args: {} }], cards: [] };
    const evalCase = sendCase({ turns, expect: expected, bank: { ...sendCase().bank, history } });
    expect(await runAssistantCase(parts, evalCase, 1)).toMatchObject({ outcome: 'reply', failed: [] });
    expect(JSON.stringify(model.seen[0])).toContain('Hello, how can I help?');
    expect(JSON.stringify(model.seen[1])).toContain('"amountAgorot\\":500');
  });

  it('each run drops its own database', async () => {
    const parts = await evalParts(new ScriptedModel([sendCall(DANA), reply()]));
    // Its own run's name only: other test files share this MongoDB.
    const opened = jest.spyOn(parts.connection, 'useDb');
    await runAssistantCase(parts, sendCase(), 1);
    const name = String(opened.mock.calls[0]?.[0]);
    expect(name).toMatch(/^eval-/);
    const { connection } = await fileStore();
    const { databases } = await connection.getClient().db().admin().listDatabases();
    expect(databases.map((db) => db.name)).not.toContain(name);
    // Nor does the connection keep it: ~600 runs would pile up (#305's review).
    const kept = (parts.connection as unknown as { otherDbs: { name: string }[] }).otherDbs;
    expect(kept.map((db) => db.name)).not.toContain(name);
  });

  it('a run with no trace has no result: its steps are unknown', async () => {
    const parts = await evalParts(new ScriptedModel([sendCall(DANA), reply()]), false);
    expect(await runAssistantCase(parts, sendCase(), 1)).toMatchObject({ outcome: 'no_result' });
  });
});

describe('a reply our code refuses', () => {
  it('is a miss, never rerun', async () => {
    const parts = await evalParts(new ScriptedModel([new AIMessage('not our JSON')]));
    const { waits, clock } = noWaits();
    expect(await runAssistantCase(parts, sendCase(), 1, clock)).toMatchObject({ outcome: 'bad_reply', apiErrors: 0 });
    expect(waits).toEqual([]);
    expect(logged()).toEqual(['Assistant: the run ended without a valid reply']);
  });

  it('a reply cut off is counted apart, never rerun', async () => {
    const cut = new AIMessage({ content: '{"kind":"ans', response_metadata: { stop_reason: 'max_tokens' } });
    const parts = await evalParts(new ScriptedModel([cut]));
    expect(await runAssistantCase(parts, sendCase(), 1, noWaits().clock)).toMatchObject({ outcome: 'cut_off' });
    expect(logged()).toEqual(['Assistant: the run ended without a valid reply']);
  });

  it('turns that do not alternate from the user to the user: no result', async () => {
    const parts = await evalParts(new ScriptedModel([reply()]));
    const turns = [{ role: 'user' as const, content: 'Hi' }, { role: 'user' as const, content: 'Hi again' }];
    expect(await runAssistantCase(parts, sendCase({ turns }), 1)).toMatchObject({ outcome: 'no_result' });
  });
});
