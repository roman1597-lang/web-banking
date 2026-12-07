// Try the assistant's graph by hand (phase 9): questions go to the real
// Claude through the real graph, and each step is printed. A question
// costs under a cent on Haiku. The tools are the bank's own, reading an
// invented account (assistant/invented-account.ts), so no database is
// needed and no real data is read. From server/:
//   npm run build
//   node --env-file=.env dist/src/admin/assistant-try-cli.js "My balance?"
// With no question it is a chat on one thread: type questions, and an
// empty line ends it. The thread starts from two invented saved turns.
// "Send 10.50 shekels to dan@example.com" pauses the run: the card our
// code built is printed, and the money (invented) moves only on `y`, and
// only to someone in the invented account's transactions.

import { createInterface } from 'node:readline/promises';
import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
  RemoveMessage,
} from '@langchain/core/messages';
import { Command, MemorySaver } from '@langchain/langgraph';
import { RUN_MS, withBudget } from '../assistant/budget';
import { sent } from '../assistant/context';
import { buildAssistantGraph } from '../assistant/graph';
import {
  INVENTED_RECEIVERS,
  INVENTED_USER,
  inventedBank,
} from '../assistant/invented-account';
import { createAssistantModel } from '../assistant/model';
import { ASSISTANT_RULES } from '../assistant/rules';
import { runInput } from '../assistant/thread';
import { accountTools, userConfig } from '../assistant/tools';
import type { Paid } from '../assistant/bank';
import type { ConfirmCard } from '../assistant/transfer';
import { loadChat } from '../config-chat';
import type { ChatTurn } from '../store/store';

// What phase 8 would have saved for this chat: a new thread starts from it.
const at = new Date();
const SAVED: ChatTurn[] = [
  { id: 'q', role: 'user', content: 'What are your opening hours?', at },
  { id: 'a', role: 'assistant', content: 'The bank is online, always.', at },
];
// The run's user is set here, in code: no question can change it.
/** A run's settings; `answer` = the user's yes or no to a card. */
const settings = (answer?: unknown) => ({
  ...withBudget(userConfig('try', INVENTED_USER, answer), RUN_MS), // as the server's runs
  recursionLimit: 6,
  streamMode: 'updates' as const,
});

type Graph = ReturnType<typeof buildAssistantGraph>;
type Lines = ReturnType<typeof createInterface>;

/** Runs the graph and prints each step as it ends. Returns the card the
 * run paused with, when it paused. */
async function run(
  graph: Graph,
  input: Parameters<Graph['stream']>[0],
  answer?: unknown,
): Promise<ConfirmCard | undefined> {
  let card: ConfirmCard | undefined;
  for await (const step of await graph.stream(input, settings(answer))) {
    if ('__interrupt__' in step) {
      // The pause: LangGraph hands back what `interrupt` was given.
      const [paused] = step.__interrupt__ as { value: ConfirmCard }[];
      card = paused?.value;
      continue;
    }
    for (const update of Object.values(step)) {
      if ('refused' in update && update.refused) {
        console.log('  refused: the turn left the thread');
      }
      if ('cut' in update && update.cut) console.log('  cut off: the turn left the thread');
      for (const message of (update.messages ?? []) as BaseMessage[]) {
        if (RemoveMessage.isInstance(message)) continue;
        const calls = AIMessage.isInstance(message) ? message.tool_calls : [];
        const asked = calls?.map((call) => `calls ${call.name}`).join(', ');
        console.log(`  ${message.getType()}: ${asked || message.text}`);
      }
    }
  }
  return card;
}

/** The answer typed at `prompt`. Input that ends there (Ctrl+D) is an
 * error: left alone, Node would exit with code 0 and print nothing. */
function typedAt(lines: Lines, prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const ended = () => reject(new Error('the input ended at a prompt'));
    lines.once('close', ended);
    lines.question(prompt).then((line) => {
      lines.off('close', ended);
      resolve(line);
    }, reject);
  });
}

/** One question through the graph. A transfer pauses it: the card is
 * printed and the answer typed here resumes the run. */
async function askOnce(
  graph: Graph,
  lines: Lines,
  question: string,
  paid: Paid,
) {
  const input = await runInput(
    graph, 'try', SAVED, question, paid, INVENTED_USER,
  );
  let card = await run(graph, input);
  while (card) {
    const shekels = (card.amountAgorot / 100).toFixed(2);
    console.log(`  paused. card: send ${shekels} shekels to ${card.toEmail}`);
    const typed = await typedAt(lines, '  confirm? y/n> ');
    const answer = { id: card.id, confirm: typed.trim() === 'y' };
    const resume = new Command({ resume: true });
    card = await run(graph, resume as Command<unknown, never, never>, answer);
  }
  const { messages } = (await graph.getState(settings())).values;
  const next = sent([...messages, new HumanMessage('')]).length - 1;
  const saved = `saved: ${messages.length} messages`;
  console.log(`  [${saved}; the next call gets ${next}]`);
}

async function main(): Promise<void> {
  const model = createAssistantModel(loadChat(process.env).chatKey);
  if (!model) throw new Error('CHAT_ANTHROPIC_API_KEY is not set, or bad');
  const bank = inventedBank(() => new Date());
  const graph = buildAssistantGraph({
    model,
    checkpointer: new MemorySaver(),
    tools: accountTools(bank.read),
    system: ASSISTANT_RULES,
    transfer: {
      pay: bank.pay,
      paid: bank.paid,
      receiver: bank.receiver,
      now: () => new Date(),
    },
  });
  const { stdin: input, stdout: output } = process;
  const lines = createInterface({ input, output });
  try {
    // Whose account this is: Claude can't say (no tool returns the
    // user's own email), and without it a 2026-12-07 run was taken for
    // the tester's own account.
    console.log(`  signed in as ${INVENTED_USER} (an invented account)`);
    console.log(`  it can pay only: ${INVENTED_RECEIVERS.join(', ')}`);
    const question = process.argv[2];
    if (question) return await askOnce(graph, lines, question, bank.paid);
    for (;;) {
      const line = (await lines.question('you> ')).trim();
      if (!line) break;
      await askOnce(graph, lines, line, bank.paid);
    }
  } finally {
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
