// POST /chat/votes (D145, D160): a thumbs up or down on one of the
// viewer's own saved answers, saved on the answer and sent as a score.

import request = require('supertest');
import { describe, expect, it } from '@jest/globals';
import type { Express } from 'express';
import type { ScoreSink } from '../src/scores';
import { VOTES_PER_ACCOUNT } from '../src/services/chat-votes';
import {
  counted,
  demoLogin,
  fillCap,
  FakeLlm,
  postChat,
  RULES,
} from './chat-helpers';
import { buildApp } from './helpers';

/** Records each score the route sends. */
class FakeScores implements ScoreSink {
  readonly sent: Parameters<ScoreSink['vote']>[] = [];
  vote(...args: Parameters<ScoreSink['vote']>): void {
    this.sent.push(args);
  }
}

/** Chat on, the scores recorded; each answer traced as `trace-1`, or,
 * with `traced` false, untraced. (Not an `undefined` trace id: a default
 * parameter would replace it.) */
async function voteApp(traced = true) {
  const scores = new FakeScores();
  const llm = new FakeLlm([traced ? { traceId: 'trace-1' } : {}]);
  const built = await buildApp({}, { llm, rules: RULES }, scores);
  return { ...built, scores };
}

function postVote(app: Express, cookie: string, body: unknown) {
  const post = request(app)
    .post('/api/chat/votes')
    .send(body as object);
  return cookie ? post.set('Cookie', cookie) : post;
}

/** A demo login with one saved answer; returns its cookie and answer id. */
async function answered(app: Express) {
  const login = await demoLogin(app);
  const res = await postChat(
    app,
    login.cookie,
    'How long is a passcode valid?',
  );
  const body = res.body as { id: string; votable: boolean };
  return { ...login, answerId: body.id, votable: body.votable };
}

describe('POST /api/chat/votes', () => {
  it('204: saved and scored; a change keeps the first time', async () => {
    const { app, clock, scores } = await voteApp();
    const { cookie, answerId } = await answered(app);
    const first = clock.now();
    await postVote(app, cookie, { answerId, vote: 'up' }).expect(204);
    clock.advance(60_000);
    await postVote(app, cookie, { answerId, vote: 'down' }).expect(204);
    expect(scores.sent).toEqual([
      ['trace-1', answerId, 'up', first],
      ['trace-1', answerId, 'down', first],
    ]);
    // GET /chat shows the vote after a reload, and never the trace.
    const chat = await request(app).get('/api/chat').set('Cookie', cookie);
    expect(chat.body.turns[1]).toMatchObject({
      id: answerId,
      vote: 'down',
      votable: true,
    });
    expect(JSON.stringify(chat.body)).not.toContain('trace-1');
  });

  it('400 VALIDATION_FAILED for a vote that is not up or down', async () => {
    const { app } = await voteApp();
    const { cookie, answerId } = await answered(app);
    const res = await postVote(app, cookie, { answerId, vote: 'sideways' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('401 NOT_LOGGED_IN: a visitor cannot vote', async () => {
    const { app, scores } = await voteApp();
    const { answerId } = await answered(app);
    const res = await postVote(app, '', { answerId, vote: 'up' });
    expect(res.status).toBe(401);
    expect(scores.sent).toEqual([]);
  });

  it("404 ANSWER_NOT_FOUND: another account's answer, or one with no trace", async () => {
    const traced = await voteApp();
    const { answerId } = await answered(traced.app);
    const other = await demoLogin(traced.app);
    const res = await postVote(traced.app, other.cookie, {
      answerId,
      vote: 'up',
    });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('ANSWER_NOT_FOUND');
    // Counted all the same, so ids can't be tried for free.
    expect(await counted(`vote:account:${other.email}`)).toBe(1);
    // Tracing was off for this answer: no trace, so no vote (PROGRESS.md).
    const untraced = await voteApp(false);
    const own = await answered(untraced.app);
    // The page shows no thumbs on it (review 2, M1).
    expect(own.votable).toBe(false);
    await postVote(untraced.app, own.cookie, {
      answerId: own.answerId,
      vote: 'up',
    }).expect(404);
    expect([...traced.scores.sent, ...untraced.scores.sent]).toEqual([]);
  });

  it('429 TOO_MANY_VOTES one past the cap, with Retry-After', async () => {
    const { app, clock, scores } = await voteApp();
    const { email, cookie, answerId } = await answered(app);
    // The 30th vote of the hour passes; the 31st is refused (D10).
    // A literal, not the code's constant: D10 says 30 (audit L11; #62).
    expect(VOTES_PER_ACCOUNT).toBe(30);
    await fillCap(`vote:account:${email}`, 29, clock.now());
    await postVote(app, cookie, { answerId, vote: 'up' }).expect(204);
    const res = await postVote(app, cookie, { answerId, vote: 'down' });
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('TOO_MANY_VOTES');
    expect(res.headers['retry-after']).toBe('3600');
    // The refused vote changed and counted nothing (review L7).
    expect(scores.sent).toHaveLength(1);
    expect(await counted(`vote:account:${email}`)).toBe(30);
    const chat = await request(app).get('/api/chat').set('Cookie', cookie);
    expect(chat.body.turns[1].vote).toBe('up');
  });
});
