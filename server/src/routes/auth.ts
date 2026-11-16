// Auth routes (spec tag Auth). Each route parses its body, calls its service
// and sends the result; errors go to the one error handler (D9).
import { Router } from 'express';
import type { Deps } from '../app';
import { signUp } from '../services/signup';
import { parseBody, SignUpRequest } from '../validation';

export function authRoutes(deps: Deps): Router {
  const router = Router();
  router.post('/auth/signup', async (req, res) => {
    const input = parseBody(SignUpRequest, req.body);
    const result = await signUp(deps, input);
    res.status(result.status).json({ email: result.email });
  });
  return router;
}
