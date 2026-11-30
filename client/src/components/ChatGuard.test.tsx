// While a guard doesn't know the account, the chat panel is hidden: nobody
// reads or sends anything in the wrong chat (D140). Its state is kept.
// Run once (D109):
//   npx vitest run --config vitest.pages.config.ts src/components/ChatGuard.test.tsx
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { appRoutes } from '../App';
import { type Reply, account, chatOf, fakeApi, renderAt } from '../test-utils';

afterEach(cleanup);

const click = async (name: string) =>
  fireEvent.click(await screen.findByRole('button', { name }));
const box = () => screen.findByLabelText('Your message') as Promise<HTMLTextAreaElement>;
// `queryByRole` skips what is hidden, as a screen reader does.
const panelButton = () => screen.queryByRole('button', { name: /^(Close chat|Chat)$/ });

/** Opens `url`'s chat and types a draft. */
async function draftOn(url: string, replies: Record<string, Reply>) {
  const api = fakeApi({ 'GET /chat': chatOf('From account a'), 'GET /chat/visitor': chatOf(), ...replies });
  renderAt(url, appRoutes);
  await click('Chat');
  fireEvent.change(await box(), { target: { value: 'A draft' } });
  return api;
}

it.each<[string, Reply]>([
  ['is loading', new Promise(() => {})],
  ['failed to load', [500]],
])("after a login, while the account %s, the visitor's chat is hidden", async (_name, reply) => {
  const { calls, replies } = await draftOn('/login', { 'POST /auth/demo': [200, {}] });
  const input = await box();
  replies['GET /account'] = reply;
  await click('Try the demo');
  if (Array.isArray(reply)) await screen.findByText(/Something went wrong/);
  await expect.poll(() => screen.queryByText('New here? Create an account')).toBeNull();
  expect(panelButton()).toBeNull();
  expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  // Chrome can leave the focus in the box for a moment as it hides.
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(calls).not.toContain('POST /chat/visitor');
  if (!Array.isArray(reply)) return;
  // The account loads after all: its own new panel, with no visitor draft.
  replies['GET /account'] = account('a@example.com');
  await click('Retry');
  expect(await screen.findByRole('button', { name: 'Chat' })).toBeTruthy();
  expect(screen.queryByDisplayValue('A draft')).toBeNull();
});

it('a page whose account fails hides the chat; once it loads, the draft is back', async () => {
  const { replies } = await draftOn('/dashboard', { 'GET /account': account('a@example.com') });
  replies['GET /account'] = [500];
  fireEvent.click(screen.getByRole('link', { name: 'Send money' }));
  await screen.findByText(/Something went wrong/);
  expect(panelButton()).toBeNull();
  replies['GET /account'] = account('a@example.com');
  await click('Retry');
  expect(await screen.findByRole('button', { name: 'Close chat' })).toBeTruthy();
  expect((await box()).value).toBe('A draft');
});
