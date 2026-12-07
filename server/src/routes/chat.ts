// The chat routes (D140). A route works out who asks; the chat service
// does the rest.

import { randomBytes } from 'node:crypto';
import { type Request, Router } from 'express';
import type { Deps } from '../app';
import { answerCard } from '../assistant/confirm';
import { askAssistant } from '../assistant/run';
import { requireLogin, viewerEmail } from '../auth';
import { readCookie } from '../cookies';
import { VISITOR_CHAT_LIFETIME_MS } from '../limits';
import {
  accountAsker,
  answerChat,
  readChat,
  unavailable,
  visitorAsker,
} from '../services/chat';
import { createChatLimits } from '../services/chat-caps';
import { createVoteLimit, voteOnAnswer } from '../services/chat-votes';
import { warnIfUntrustedProxy } from '../trusted-proxies';
import { ChatRequest, ConfirmationRequest, parseBody, VoteRequest } from '../validation';

const VISITOR_COOKIE = 'chat_visitor';

/** The visitor's cookie value, or undefined when there is none or it is
 * not in the form we make. */
function visitorId(req: Request): string | undefined {
  const sent = readCookie(req, VISITOR_COOKIE);
  // `[\w-]{43}` = 32 bytes in base64url: letters, digits, `_` and `-`.
  return sent && /^[\w-]{43}$/.test(sent) ? sent : undefined;
}

export function chatRoutes(deps: Deps): Router {
  const router = Router();
  const limits = createChatLimits(deps.store);
  const voteLimit = createVoteLimit(deps.store);
  // After a reload. The asker is POST /chat's, so both always mean the
  // same chat.
  router.get('/chat', requireLogin(deps), async (_req, res) => {
    const asker = await accountAsker(deps, limits, viewerEmail(res));
    // A private chat: no browser or CDN may keep it.
    res.set('Cache-Control', 'no-store').json(await readChat(deps, asker));
  });
  // A login is required, never optional: once the 15-minute cookie is gone,
  // an optional one would take a user for a visitor (D140).
  // Phase 9 (D177): the assistant answers when it is on, else the FAQ bot.
  router.post('/chat', requireLogin(deps), async (req, res) => {
    const { message } = parseBody(ChatRequest, req.body);
    const email = viewerEmail(res);
    const asker = await accountAsker(deps, limits, email);
    const { chat, assistant } = deps;
    const answer =
      chat && assistant
        ? await askAssistant(deps, assistant, asker, email, message)
        : await answerChat(deps, asker, message);
    res.status(200).json(answer);
  });
  // Phase 9 (D173): the answer to a transfer card. With the assistant off
  // it is a 503: the FAQ bot never proposes a transfer.
  router.post('/chat/confirmations', requireLogin(deps), async (req, res) => {
    const answer = parseBody(ConfirmationRequest, req.body);
    const { chat, assistant } = deps;
    if (!chat || !assistant) throw unavailable();
    const email = viewerEmail(res);
    const asker = await accountAsker(deps, limits, email);
    res.status(200).json(await answerCard(deps, assistant, asker, email, answer));
  });
  // Logged in only (D145): a vote names an answer, found only in the
  // caller's own chat. It needs no model, so it works while chat is off.
  router.post('/chat/votes', requireLogin(deps), async (req, res) => {
    const { answerId, vote } = parseBody(VoteRequest, req.body);
    const email = viewerEmail(res);
    const { owner, now } = await accountAsker(deps, limits, email);
    await voteOnAnswer(deps, voteLimit, { email, owner, now }, answerId, vote);
    res.status(204).end();
  });
  // Reads only: it never makes or renews the cookie, so a page load neither
  // starts a chat nor extends one, and it counts in no cap.
  router.get('/chat/visitor', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const id = visitorId(req);
    if (!id) {
      res.json({ turns: [] });
      return;
    }
    const asker = visitorAsker(deps, limits, id, req.ip ?? 'unknown');
    res.json(await readChat(deps, asker));
  });
  // Logged out: it reads only the visitor's own cookie, never a login.
  router.post('/chat/visitor', async (req, res) => {
    const { message } = parseBody(ChatRequest, req.body);
    // The cap is per IP, so the log says when a proxy hides the real one.
    warnIfUntrustedProxy(req.get('X-Forwarded-For'), req.ip);
    const id = visitorId(req) ?? randomBytes(32).toString('base64url');
    const asker = visitorAsker(deps, limits, id, req.ip ?? 'unknown');
    const answer = await answerChat(deps, asker, message);
    // Only after an answer: a refused or failed message saved nothing new.
    res.cookie(VISITOR_COOKIE, id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: deps.config.secureCookies,
      path: '/api/chat/visitor',
      maxAge: VISITOR_CHAT_LIFETIME_MS, // Express takes milliseconds
    });
    res.status(200).json(answer);
  });
  return router;
}
