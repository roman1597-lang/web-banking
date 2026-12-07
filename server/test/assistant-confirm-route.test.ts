// POST /api/chat/confirmations through the route (phase 9; D173, D177):
// one success and the route's own errors. The service's cases are in
// assistant-confirm.test.ts.
import { beforeAll, describe, expect, it } from '@jest/globals';
import type { AIMessage } from '@langchain/core/messages';
import type { Express } from 'express';
import request from 'supertest';
import { assistantOn } from '../src/assistant/wiring';
import { openAsk, savers } from './assistant-ask-helpers';
import { ANSWER, sendCall } from './assistant-transfer-helpers';
import { demoLogin, FakeLlm, postChat, RULES } from './chat-helpers';
import { buildApp } from './helpers';
import { ScriptedModel } from './scripted-model';

beforeAll(openAsk);
const chat = { llm: new FakeLlm(), rules: RULES };
const confirmation = (app: Express, cookie: string, body: object) =>
  request(app).post('/api/chat/confirmations').set('Cookie', cookie).send(body);

describe('POST /api/chat/confirmations', () => {
  it('a yes through the route pays the saved card, never the body; the reply is saved', async () => {
    const script: AIMessage[] = []; // filled once the receiver exists
    const built = await buildApp({}, chat, undefined, (bank) => assistantOn(bank, new ScriptedModel(script), savers));
    const ana = await demoLogin(built.app);
    const bo = await demoLogin(built.app); // a demo sends to demos only (D125)
    script.push(sendCall({ toEmail: bo.email, amountAgorot: 100 }), ANSWER);
    const shown = await postChat(built.app, ana.cookie, 'Send ₪1 to Bo.');
    const { confirmationId } = (shown.body as { confirmation: { confirmationId: string } }).confirmation;
    const balance = async (email: string) => (await built.store.getAccount(email))?.balanceAgorot ?? 0;
    const before = [await balance(ana.email), await balance(bo.email)];
    // An amount and a receiver in the body are dropped: only the card counts.
    const smuggled = { amountAgorot: 9, toEmail: ana.email };
    const res = await confirmation(built.app, ana.cookie, { confirmationId, confirm: true, ...smuggled });
    expect(res.status).toBe(200);
    expect([await balance(ana.email), await balance(bo.email)]).toEqual([before[0]! - 100, before[1]! + 100]);
    const transfer = { status: 'sent' };
    expect(res.body).toEqual({ id: expect.any(String), kind: 'answered', answer: 'ok', votable: false, transfer });
    const saved = await request(built.app).get('/api/chat').set('Cookie', ana.cookie);
    expect((saved.body as { turns: { content: string }[] }).turns.at(-2)?.content).toBe('Yes, send it.');
  });

  it('400 without a yes or no; 503 while the assistant is off (no FAQ bot here)', async () => {
    const off = await buildApp({}, chat);
    const { cookie } = await demoLogin(off.app);
    const confirmationId = '00000000-0000-4000-8000-000000000000';
    const bad = await confirmation(off.app, cookie, { confirmationId });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    const res = await confirmation(off.app, cookie, { confirmationId, confirm: true });
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ code: 'CHAT_UNAVAILABLE' });
  });
});
