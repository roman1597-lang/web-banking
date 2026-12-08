// Runs the assistant's eval on the real Claude (box 95): every run costs
// money, at most $5 over all of them (D181). Start it with
// server/eval/assistant-eval.js, which gives it a MongoDB of its own (D183).
// How to run it, and the rules: server/eval/README.md.

import { join } from 'node:path';
import { loadChat } from '../config-chat';
import { assistantEvalCommand } from './assistant-eval-command';
import { createAssistantRunAll, evalMongoUri } from './assistant-eval-wiring';
import { EXIT } from './eval-command';

// Until a run ends. Node exits with 0, our code for a pass, if nothing is
// left to wait for, even if main() never finished.
process.exitCode = EXIT.crashed;

async function main(): Promise<number> {
  const uri = evalMongoUri(process.env);
  const { chatKey, tracing, off } = loadChat(process.env);
  if (!chatKey || !tracing) {
    throw new Error(`The eval needs every key. ${off.join('. ')}`);
  }
  // This file runs from server/dist/src/admin/.
  const root = join(__dirname, '../../../eval');
  const runAll = createAssistantRunAll(chatKey, tracing, uri);
  return assistantEvalCommand(process.argv.slice(2), root, runAll);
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
