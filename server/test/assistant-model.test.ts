// Claude behind the assistant's graph (phase 9): the real ChatAnthropic
// with a fake `fetch`, so each assertion is about the request Claude would
// get. Nothing reaches the network. A Watch-AI item: ChatAnthropic built
// without the key, the address, the retries and the timeout passed in.
import { afterEach, describe, expect, it } from '@jest/globals';
import { HumanMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { MemorySaver } from '@langchain/langgraph';
import { z } from 'zod';
import { buildAssistantGraph } from '../src/assistant/graph';
import { createAssistantModel } from '../src/assistant/model';
import { EFFORT, MAX_TOKENS, MODEL } from '../src/llm-claude';
import { claudeMessage, fakeClaude } from './claude-helpers';

const KEY = ['sk', 'ant', 'test-only'].join('-');
// What the SDK and LangChain would read by themselves.
const ENV = {
  ANTHROPIC_BASE_URL: 'https://elsewhere.example',
  ANTHROPIC_CUSTOM_HEADERS: 'authorization: Bearer other\nX-Api-Key: other',
};
const BALANCE = '{"balanceAgorot":523400}';
const getBalance = tool(async () => BALANCE, {
  name: 'get_balance',
  description: "The logged-in user's balance.",
  schema: z.object({}),
});

/** One question through a graph whose model's fetch plays `script` back. */
function ask(...script: Parameters<typeof fakeClaude>) {
  const fake = fakeClaude(...script);
  // `!` = it exists: KEY is set.
  const model = createAssistantModel(KEY, { fetch: fake.fetch })!;
  const graph = buildAssistantGraph({
    model,
    checkpointer: new MemorySaver(), // in a test only; the server's is MongoDB
    tools: [getBalance],
    system: 'Rules.',
  });
  const input = { messages: [new HumanMessage('My balance?')] };
  const run = graph.invoke(input, { configurable: { thread_id: 't-1' } });
  return { calls: fake.calls, graph, model, run };
}

afterEach(() => {
  for (const name of Object.keys(ENV)) delete process.env[name];
});

describe('createAssistantModel', () => {
  it('no key, no model (D143)', () => {
    expect(createAssistantModel(undefined)).toBeUndefined();
  });

  it('our key, the fixed address, strict tools, JSON output', async () => {
    Object.assign(process.env, ENV);
    // Claude's first answer asks for the tool; its second is the JSON reply.
    const toolUse = claudeMessage(null, 'tool_use');
    const call = { type: 'tool_use', id: 'toolu_1', name: 'get_balance' };
    toolUse.body.content.push({ ...call, input: {} } as never);
    const reply = claudeMessage('{"kind":"answered","answer":"₪5,234.00"}');
    const { calls, graph, model, run } = ask(toolUse, reply);
    await run;
    expect(calls).toHaveLength(2);
    const schema = { required: ['kind', 'answer'] };
    const format = { type: 'json_schema', schema };
    for (const { url, headers, body } of calls) {
      expect(url).toBe('https://api.anthropic.com/v1/messages');
      expect(headers.get('authorization')).toBe(`Bearer ${KEY}`);
      expect(headers.get('x-api-key')).toBeNull();
      expect(headers.get('x-stainless-timeout')).toBe('12'); // seconds a try
      expect(body).toMatchObject({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: 'Rules.', // the same text on every call
        tools: [{ name: 'get_balance', strict: true }],
        // Claude's own JSON output for { kind, answer }, beside the tools.
        output_config: { effort: EFFORT, format },
      });
      // Absent = `auto`: Claude decides. Never forced (Sonnet answers 400).
      expect(body).not.toHaveProperty('tool_choice');
    }
    const result = { type: 'tool_result', content: BALANCE };
    // The turn in progress goes back unchanged, its thinking block too;
    // the account data is in the tool result and nowhere else.
    expect(calls[1]!.body.messages).toEqual([
      { role: 'user', content: 'My balance?' },
      { role: 'assistant', content: toolUse.body.content },
      { role: 'user', content: [expect.objectContaining(result)] },
    ]);
    // A later question: that turn goes back without its thinking blocks,
    // since a new turn changes what stands before them.
    const again = { messages: [new HumanMessage('And now?')] };
    await graph.invoke(again, { configurable: { thread_id: 't-1' } });
    const earlier = (calls[2]!.body.messages as object[]).slice(0, 4);
    expect(earlier).toHaveLength(4); // question, tool call, result, answer
    expect(JSON.stringify(earlier)).not.toContain('thinking');
    // Logging and the SDK's own traces stay off, as in phase 8's client.
    const quiet = { logLevel: 'warn', openTelemetry: false };
    expect(model.clientOptions).toMatchObject(quiet);
    // LangChain hands a model's fields to tracing callbacks: no key there.
    expect(JSON.stringify(model)).not.toContain(KEY);
  });

  it("Claude's refusal is seen: the run is marked, nothing is kept", async () => {
    // The real ChatAnthropic's reply, so the mark is read where it puts it.
    const { run } = ask(claudeMessage('I cannot help.', 'refusal'));
    expect(await run).toMatchObject({ refused: true, messages: [] });
  });

  it('a failed call is tried once more, not six times', async () => {
    const { calls, run } = ask('down');
    await expect(run).rejects.toThrow();
    expect(calls).toHaveLength(2);
  });
});
