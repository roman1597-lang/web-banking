// Try the assistant's graph by hand (phase 9): one question goes to the
// real Claude through the real graph, and each step is printed. A run
// costs under a cent on Haiku. The account is invented: one tool with a
// fixed balance, until the bank's own tools exist. From server/:
//   npm run build
//   node --env-file=.env dist/src/admin/assistant-try-cli.js "My balance?"

import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { MemorySaver } from '@langchain/langgraph';
import { z } from 'zod';
import { buildAssistantGraph } from '../assistant/graph';
import { createAssistantModel } from '../assistant/model';
import { loadChat } from '../config-chat';

const RULES =
  'You are the assistant of a demo bank. For account data, call a tool; ' +
  'never guess a number. `kind` is `answered`, `off_topic` (not about ' +
  'banking) or `unknown`; `answer` is one short sentence.';
// Invented data: this command reads no real account.
const getBalance = tool(async () => '{"balanceAgorot":523400}', {
  name: 'get_balance',
  description: "The logged-in user's balance in agorot (100 = ₪1).",
  schema: z.object({}),
});

async function main(): Promise<void> {
  const model = createAssistantModel(loadChat(process.env).chatKey);
  if (!model) throw new Error('CHAT_ANTHROPIC_API_KEY is not set, or bad');
  const graph = buildAssistantGraph({
    model,
    // In memory: this command runs once and exits. The server's saver is
    // MongoDB's (store/mongo/checkpointers.ts).
    checkpointer: new MemorySaver(),
    tools: [getBalance],
    system: RULES,
  });
  const question = process.argv[2] ?? 'What is my balance?';
  const states = await graph.stream(
    { messages: [new HumanMessage(question)] },
    // 6 steps at most. 'values' = the whole state after each step.
    {
      configurable: { thread_id: 'try' },
      recursionLimit: 6,
      streamMode: 'values',
    },
  );
  for await (const { messages } of states) {
    // Each step added one message here: print it, by its kind.
    const message = messages.at(-1);
    if (!message) continue;
    const calls = AIMessage.isInstance(message) ? message.tool_calls : [];
    const asked = calls?.map((call) => `calls ${call.name}`).join(', ');
    console.log(`${message.getType()}: ${asked || message.text}`);
  }
}

main().catch((err: unknown) => {
  // The message too, unlike the server's logs: it can repeat what was
  // sent, which here is your own question and invented data, and a 400
  // from Claude is what a first run is for.
  console.error(err instanceof Error ? `${err.name}: ${err.message}` : err);
  process.exitCode = 1;
});
