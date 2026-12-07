// The parts POST /chat's assistant stands on (phase 9; D177): when the
// server turns it off, and how a chat's thread id is made before the
// first run (`chatThread`).
import { beforeAll, describe, expect, it } from '@jest/globals';
import { createAssistant } from '../src/assistant/wiring';
import {
  type Checkpointers,
  openCheckpointers,
} from '../src/store/mongo/checkpointers';
import type { Store } from '../src/store/store';
import { FakeClock } from './helpers';
import { fileStore } from './mongo';

const clock = new FakeClock();
const bank = () => ({ store, clock, notifier: { transferReceived: () => undefined } });
const KEY = 'sk-ant-test-key'; // never sent: building the model calls nothing
let store: Store;
let savers: Checkpointers;
beforeAll(async () => {
  const file = await fileStore();
  store = file.store;
  const opened = await openCheckpointers(file.connection);
  if (!opened) throw new Error('no savers');
  savers = opened;
});

describe('createAssistant', () => {
  it('off, with a line, while LangChain would log; off with no key or no savers', () => {
    const lines: string[] = [];
    const warn = (line: string) => lines.push(line);
    // Written out, so a name dropped from the list fails here.
    const names = ['LANGCHAIN_VERBOSE', 'LANGCHAIN_TRACING_V2', 'LANGSMITH_TRACING',
      'LANGSMITH_TRACING_V2', 'LANGCHAIN_TRACING'];
    for (const name of names) {
      // Any value, "false" too: only the name is read.
      expect(createAssistant(bank(), KEY, savers, { [name]: 'false' }, warn)).toBeUndefined();
    }
    expect(lines).toEqual(names.map((name) => `The assistant is off: ${name} would log every prompt`));
    expect(createAssistant(bank(), undefined, savers, {}, warn)).toBeUndefined();
    expect(createAssistant(bank(), KEY, undefined, {}, warn)).toBeUndefined();
    expect(lines).toHaveLength(5); // the other two have their own lines
    const on = createAssistant(bank(), KEY, savers, {}, warn);
    expect(on?.graphs.account).not.toBe(on?.graphs.demo);
  });
});

describe('chatThread', () => {
  it('one id for two first calls at once; a new chat replaces an expired one', async () => {
    const now = clock.now();
    const end = new Date(now.getTime() + 60_000);
    const ids = await Promise.all([1, 2].map(() => store.chatThread('o:1', now, end)));
    expect(ids[0]).toEqual(expect.any(String));
    expect(ids[1]).toBe(ids[0]);
    // The same id while the chat lives, and its end does not move.
    const later = new Date(now.getTime() + 30_000);
    expect(await store.chatThread('o:1', later, new Date(end.getTime() + 1))).toBe(ids[0]);
    expect((await store.getChat('o:1', later))?.expiresAt).toEqual(end);
    // Past its end, a new chat with a new id, though the old one is on disk.
    const after = new Date(end.getTime() + 1);
    const fresh = await store.chatThread('o:1', after, new Date(after.getTime() + 60_000));
    expect(fresh).not.toBe(ids[0]);
    expect((await store.getChat('o:1', after))?.turns).toEqual([]);
  });
});
