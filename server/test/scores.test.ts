// The Langfuse score of a vote (D160), with a fake client: its fixed id and
// first time, so a changed vote overwrites the score; one send at a time,
// so an older vote can't land last; and a failed send that never reaches
// the route.

import { describe, expect, it, jest } from '@jest/globals';
import { MAX_WAITING, scoreSink, type ScoreClient } from '../src/scores';

/** Lets every promise chained so far run (the sink sends in order). */
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A client that records each score. `flush` = what each flush does. */
function fakeClient(flush: () => Promise<void> = () => Promise.resolve()) {
  const created: { id?: string; value?: unknown }[] = [];
  const client: ScoreClient = {
    score: { create: (data) => void created.push(data) },
    flush,
  };
  return { client, created };
}

describe('scoreSink', () => {
  it('one boolean score per answer, at the first vote time', async () => {
    const { client, created } = fakeClient();
    const sink = scoreSink(client, 'production');
    const first = new Date('2100-01-01T12:00:00.000Z');
    sink.vote('trace-1', 'answer-1', 'up', first);
    sink.vote('trace-1', 'answer-1', 'down', first);
    await settle();
    const score = {
      id: 'vote-answer-1',
      traceId: 'trace-1',
      name: 'user-vote',
      dataType: 'BOOLEAN',
      environment: 'production',
      timestamp: '2100-01-01T12:00:00.000Z',
    };
    expect(created).toEqual([
      { ...score, value: 1 },
      { ...score, value: 0 },
    ]);
  });

  it('a vote waits for the send before it (review M1)', async () => {
    // The SDK sends a timed-out batch once more: if two sends overlapped,
    // the older vote could arrive last and win in Langfuse.
    let release = () => {};
    const slow = () => new Promise<void>((resolve) => (release = resolve));
    const { client, created } = fakeClient(slow);
    const sink = scoreSink(client, 'production');
    sink.vote('t', 'a', 'up', new Date());
    sink.vote('t', 'a', 'down', new Date());
    await settle();
    expect(created.map((s) => s.value)).toEqual([1]); // down still waits
    release();
    await settle();
    expect(created.map((s) => s.value)).toEqual([1, 0]);
  });

  it('while a send is out, only the newest vote per answer waits, at most MAX_WAITING (review 2, M3)', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    let release = () => {};
    const slow = () => new Promise<void>((resolve) => (release = resolve));
    const { client, created } = fakeClient(slow);
    const sink = scoreSink(client, 'production');
    sink.vote('t', 'a', 'up', new Date()); // out now
    sink.vote('t', 'b', 'up', new Date());
    sink.vote('t', 'b', 'down', new Date());
    sink.vote('t', 'b', 'up', new Date()); // b waits once, as up
    for (let i = 0; i < MAX_WAITING; i += 1) {
      sink.vote('t', `many-${i}`, 'up', new Date());
    }
    // One too many: the oldest waiting one, b's, is dropped and logged.
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      'Scores: too many votes waiting; the oldest was not sent',
    );
    release();
    await settle();
    expect(created.map((s) => s.id)).toEqual(['vote-a', 'vote-many-0']);
    log.mockRestore();
  });

  it('a failed send is logged by name only and never thrown', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { client, created } = fakeClient(() =>
      Promise.reject(new Error('secret detail')),
    );
    const sink = scoreSink(client, 'production');
    expect(() => sink.vote('t', 'a', 'up', new Date())).not.toThrow();
    await settle();
    expect(log).toHaveBeenCalledWith('Scores: a vote was not sent: Error');
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret detail');
    // A failed send doesn't stop the next vote.
    sink.vote('t', 'a', 'down', new Date());
    await settle();
    expect(created).toHaveLength(2);
    log.mockRestore();
  });
});
