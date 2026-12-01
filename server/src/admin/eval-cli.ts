// Runs the chatbot's eval on the real Claude, and sends it to Langfuse
// (D138, D144). Each run costs money. How to run it, and the rules:
// server/eval/README.md, "Running it".

import { join } from 'node:path';
import { loadChat } from '../config-chat';
import { evalCommand, EXIT } from './eval-command';
import { createRunAll } from './eval-wiring';

// Until a run ends. Node exits with 0, our code for a pass, if nothing is
// left to wait for, even if main() never finished.
process.exitCode = EXIT.crashed;

async function main(): Promise<number> {
  const { chatKey, tracing, off } = loadChat(process.env);
  if (!chatKey || !tracing) {
    throw new Error(`The eval needs every key. ${off.join('. ')}`);
  }
  // This file runs from server/dist/src/admin/.
  const root = join(__dirname, '../../../eval');
  const runAll = createRunAll(chatKey, tracing);
  return evalCommand(process.argv.slice(2), root, runAll);
}

main().then(
  (code) => {
    // Not process.exit(), which could cut off a send.
    process.exitCode = code;
  },
  (err: unknown) => {
    // The exit code stays EXIT.crashed.
    console.error(err instanceof Error ? err.message : 'unknown error');
  },
);
