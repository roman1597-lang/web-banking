// Shared by the chat route tests: a fake model, the app with chat switched
// on, and a way to fill a cap without sending hundreds of messages.
import request = require('supertest');
import type { Express } from 'express';
import type { Config } from '../src/config';
import type { Llm, LlmReply } from '../src/llm';
import { buildApp } from './helpers';
import { fileStore } from './mongo';

export const RULES = 'Test rules: banking help only.';

/** A model that records what it was sent and plays its replies back in
 * order; an Error is thrown, the last entry repeats. */
export class FakeLlm implements Llm {
  readonly requests: Parameters<Llm['answer']>[0][] = [];
  constructor(private readonly replies: (Partial<LlmReply> | Error)[] = [{}]) {}

  async answer(req: Parameters<Llm['answer']>[0]): Promise<LlmReply> {
    const next = this.replies[this.requests.length] ?? this.replies.at(-1);
    this.requests.push(req);
    if (next instanceof Error) throw next;
    return {
      kind: 'answered',
      answer: 'A passcode is valid for 5 minutes.',
      usage: { inputTokens: 1, outputTokens: 1 },
      ...next,
    };
  }
}

/** The app with chat on, answered by `llm`; `config` = changed settings. */
export function chatApp(
  llm: Llm = new FakeLlm(),
  config: Partial<Config> = {},
) {
  return buildApp(config, { llm, rules: RULES });
}

/** Logs in to a new demo account; returns its email and access cookie. */
export async function demoLogin(app: Express) {
  const res = await request(app).post('/api/auth/demo');
  const cookies = res.headers['set-cookie'] as unknown as string[];
  const access = cookies.find((c) => c.startsWith('access_token=')) ?? '';
  return {
    email: (res.body as { email: string }).email,
    cookie: access.split(';')[0] ?? '',
  };
}

/** POST /api/chat with a login cookie ('' = logged out); `extra` = more
 * body fields, which the server must ignore. */
export function postChat(
  app: Express,
  cookie: string,
  message: unknown,
  extra: object = {},
) {
  const post = request(app).post('/api/chat').send({ message, ...extra });
  return cookie ? post.set('Cookie', cookie) : post;
}

/** Records `n` messages for a cap's key at `at`, as the limiter does. */
export async function fillCap(key: string, n: number, at: Date) {
  const { connection } = await fileStore();
  const doc = { key, at, expiresAt: new Date(at.getTime() + 86_400_000) };
  await connection
    .collection('loginattempts')
    .insertMany(Array.from({ length: n }, () => ({ ...doc })));
}

/** How many messages count for a demo: its account, shared, the site. */
export async function demoCounts(email: string): Promise<number[]> {
  const keys = [`chat:account:${email}`, 'chat:shared:all', 'chat:site:all'];
  return Promise.all(keys.map(counted));
}

/** How many messages count for a cap's key. */
export async function counted(key: string): Promise<number> {
  const { connection } = await fileStore();
  return connection.collection('loginattempts').countDocuments({ key });
}
