// POST /api/calls/invited/end (spec `endInvitedCall`, D209) and the push
// `call:ended` (asyncapi.yaml): support hangs up, the customer is told.

import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { Socket } from 'socket.io-client';
import {
  cookieLine, endAccount, postCall, postEnd, postInvited, startedCall,
} from './call-helpers';
import { demoLogin } from './chat-helpers';
import { buildApp, expectError } from './helpers';
import { closeAll, online, serve } from './socket-helpers';

afterEach(async () => {
  await closeAll();
  jest.restoreAllMocks();
});

/** A call support has joined; `cookie` is support's. */
async function joinedCall() {
  const started = await startedCall();
  const cookie = cookieLine(await postInvited(started.app, started.code));
  return { ...started, cookie };
}
const access = (cookie: string) => cookie.split('=')[1] ?? '';
/** Every `call:ended` this socket gets. */
function endings(socket: Socket) {
  const got: unknown[] = [];
  socket.on('call:ended', (event: unknown) => got.push(event));
  return got;
}

describe('POST /api/calls/invited/end', () => {
  it('204: the customer is told, nobody else, and the call is over', async () => {
    const { app, call, code, cookie, customer, sockets } = await joinedCall();
    const omer = await demoLogin(app);
    const { url } = await serve({ app, sockets });
    const theirs = await online(url, access(customer.cookie));
    const omers = await online(url, access(omer.cookie));
    const [mine, others] = [endings(theirs), endings(omers)];
    const told = new Promise((done) => theirs.once('call:ended', done));

    expect((await postEnd(app, code, cookie)).status).toBe(204);
    await told;
    // The id only: no room, token or name in a push.
    expect(mine).toEqual([{ callId: call.callId }]);
    // Events arrive in order: had the push gone to everybody, it would be
    // here before Omer's own.
    const marker = new Promise((done) => omers.once('call:ended', done));
    sockets.notifier.callEnded(omer.email, 'marker');
    await marker;
    expect(others).toEqual([{ callId: 'marker' }]);
    // The link is dead, and the customer's next press is a new call.
    expectError(await postInvited(app, code, cookie), 404, 'INVITE_NOT_FOUND');
    const next = await postCall(app, customer.cookie, { topic: 'other' });
    expect(next.body.callId).not.toBe(call.callId);
    // A second hang-up has nothing left to close, the new call included.
    expectError(await postEnd(app, code, cookie), 404, 'INVITE_NOT_FOUND');
    const back = await postCall(app, customer.cookie, { topic: 'other' });
    expect(back.body.callId).toBe(next.body.callId);
  });

  it('404 without the cookie of the browser that joined: the call goes on', async () => {
    const { app, call, code, cookie, customer, clock } = await joinedCall();
    for (const wrong of ['', 'call_invite=another', customer.cookie])
      expectError(await postEnd(app, code, wrong), 404, 'INVITE_NOT_FOUND');
    expectError(await postEnd(app, 'wrong-code', cookie), 404, 'INVITE_NOT_FOUND');
    const still = await postCall(app, customer.cookie, { topic: 'other' });
    expect(still.body.callId).toBe(call.callId);
    // After the 60 minutes for rejoining, hanging up still works.
    clock.advance(90 * 60_000);
    expect((await postEnd(app, code, cookie)).status).toBe(204);
  });

  it('a database error closes nothing: the retry works and tells the customer', async () => {
    const { app, call, code, cookie, sockets, store } = await joinedCall();
    const told = jest.spyOn(sockets.notifier, 'callEnded');
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(store, 'getAccount').mockRejectedValueOnce(new Error('database down'));
    expect((await postEnd(app, code, cookie)).status).toBe(500);
    expect(told).not.toHaveBeenCalled();
    expect((await postEnd(app, code, cookie)).status).toBe(204);
    expect(told).toHaveBeenCalledWith(expect.any(String), call.callId);
  });

  it("404 once the customer's account has ended; 400 with no code", async () => {
    for (const deleted of [false, true]) {
      const { app, code, cookie, customer, ...built } = await joinedCall();
      expectError(await postEnd(app, '', cookie), 400, 'VALIDATION_FAILED');
      await endAccount(built, customer.email, deleted);
      expectError(await postEnd(app, code, cookie), 404, 'INVITE_NOT_FOUND');
    }
  });

  it('works with calls off: a wrong code is a 404 there too, not a 503', async () => {
    const { app } = await buildApp();
    expectError(await postEnd(app, 'any-code'), 404, 'INVITE_NOT_FOUND');
  });

  it('a push that fails: logged with no email, and the call is closed all the same', async () => {
    const { app, code, cookie, sockets } = await joinedCall();
    jest.spyOn(sockets.notifier, 'callEnded').mockImplementation(() => {
      throw new Error('socket server down');
    });
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect((await postEnd(app, code, cookie)).status).toBe(204);
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain('@');
    expectError(await postInvited(app, code, cookie), 404, 'INVITE_NOT_FOUND');
  });
});
