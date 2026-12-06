// Try the assistant's graph by hand (phase 9): questions go to the real
// Claude through the real graph, and each step is printed. A question
// costs under a cent on Haiku. The account is invented: one tool with a
// fixed balance, until the bank's own tools exist. From server/:
//   npm run build
//   node --env-file=.env dist/src/admin/assistant-try-cli.js "My balance?"
// With no question it is a chat on one thread: type questions, and an
// empty line ends it. The thread starts from two invented saved turns.

import { createInterface } from 'node:readline/promises';
import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
  RemoveMessage,
} from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { MemorySaver } from '@langchain/langgraph';
import { z } from 'zod';
import { sent } from '../assistant/context';
import { buildAssistantGraph } from '../assistant/graph';
import { createAssistantModel } from '../assistant/model';
import { runInput } from '../assistant/thread';
import { loadChat } from '../config-chat';
import type { ChatTurn } from '../store/store';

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

// What phase 8 would have saved for this chat: a new thread starts from it.
const at = new Date();
const SAVED: ChatTurn[] = [
  { id: 'q', role: 'user', content: 'What are your opening hours?', at },
  { id: 'a', role: 'assistant', content: 'The bank is online, always.', at },
];
const config = { configurable: { thread_id: 'try' }, recursionLimit: 6 };

type Graph = ReturnType<typeof buildAssistantGraph>;

/** One question through the graph; each step is printed as it ends. */
async function askOnce(graph: Graph, question: string): Promise<void> {
  const input = await runInput(graph, 'try', SAVED, question);
  // 6 steps at most. 'updates' = what each node returned, as it returns.
  const steps = await graph.stream(input, { ...config, streamMode: 'updates' });
  for await (const step of steps) {
    for (const update of Object.values(step)) {
      if (update.refused) console.log('  refused: the turn left the thread');
      for (const message of (update.messages ?? []) as BaseMessage[]) {
        if (RemoveMessage.isInstance(message)) continue;
        const calls = AIMessage.isInstance(message) ? message.tool_calls : [];
        const asked = calls?.map((call) => `calls ${call.name}`).join(', ');
        console.log(`  ${message.getType()}: ${asked || message.text}`);
      }
    }
  }
  // The thread as saved, and how much of it the next question goes with.
  const { messages } = (await graph.getState(config)).values;
  const next = sent([...messages, new HumanMessage('')]).length - 1;
  console.log(`  [saved: ${messages.length} messages; the next call gets ${next}]`);
}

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
  const question = process.argv[2];
  if (question) return askOnce(graph, question);
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (;;) {
      const line = (await lines.question('you> ')).trim();
      if (!line) break;
      await askOnce(graph, line);
    }
  } finally {
    // After an error too: an open readline keeps the process alive.
    lines.close();
  }
}

main().catch((err: unknown) => {
  // The message too, unlike the server's logs: it can repeat what was
  // sent, which here is your own question and invented data, and a 400
  // from Claude is what a first run is for.
  console.error(err instanceof Error ? `${err.name}: ${err.message}` : err);
  process.exitCode = 1;
});
