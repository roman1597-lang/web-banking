// The chat routes (D140). A route works out who asks; the chat service
// does the rest.

import { Router } from 'express';
import type { Deps } from '../app';
import { requireLogin, viewerEmail } from '../auth';
import { accountAsker, answerChat, createChatLimits } from '../services/chat';
import { ChatRequest, parseBody } from '../validation';

export function chatRoutes(deps: Deps): Router {
  const router = Router();
  const limits = createChatLimits(deps.store);
  // A login is required, never optional: once the 15-minute cookie is gone,
  // an optional one would take a user for a visitor (D140).
  router.post('/chat', requireLogin(deps), async (req, res) => {
    const { message } = parseBody(ChatRequest, req.body);
    const asker = await accountAsker(deps, limits, viewerEmail(res));
    res.status(200).json(await answerChat(deps, asker, message));
  });
  return router;
}
