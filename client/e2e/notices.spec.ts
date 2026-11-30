// Two users, two browsers (phase 7, D131): A sends money, and B's open
// dashboard shows it within 5 s, with no reload: the toast, the newest
// row and the balance. Two demo accounts (D125) on dev and on the deploy:
// a demo account sends only to demo accounts, and on the deploy only one
// real account can sign up (D112). Each browser context is a separate
// browser profile: its own cookies, so two logins at once.
import { expect, test, type Browser, type Page, type WebSocket } from '@playwright/test';

// "₪1,234.50" -> 123450 agorot (digits only).
const agorot = (text: string | null) => Number((text ?? '').replace(/[^\d]/g, ''));

/** A new browser profile on a new demo account's dashboard. */
async function demoUser(browser: Browser) {
  const context = await browser.newContext();
  const page: Page = await context.newPage();
  // Every WebSocket the page opens, from its first moment.
  const sockets: WebSocket[] = [];
  page.on('websocket', (ws) => sockets.push(ws));
  await page.goto('/login');
  await page.getByRole('button', { name: 'Try the demo' }).click();
  // The header shows the account's email (demo- and 16 hex digits).
  const email = page.getByText(/^demo-[0-9a-f]{16}@example\.com$/);
  await expect(email).toBeVisible({ timeout: 30_000 }); // a cold start
  return { page, sockets, email: (await email.textContent()) ?? '' };
}

test('A sends; B sees it within 5 s, no reload (D131-D134)', async ({ browser }) => {
  const b = await demoUser(browser);
  const a = await demoUser(browser);
  const balance = b.page.getByText(/^₪[\d,]+\.\d{2}$/);
  const before = agorot(await balance.textContent());
  // A mark in B's page: a reload would wipe it. `globalThis` = the
  // page's window (this function runs inside the browser).
  type Marked = { noReload?: boolean };
  await b.page.evaluate(() => {
    (globalThis as Marked).noReload = true;
  });

  await a.page.getByRole('link', { name: 'Send money' }).click();
  await a.page.getByLabel('To (email)').fill(b.email);
  await a.page.getByLabel('Amount (₪)').fill('0.25');
  await a.page.getByRole('button', { name: 'Send' }).click();
  await expect(a.page.getByText('Transfer done')).toBeVisible();

  // B, with no action: the toast, then the row and the balance (D134's
  // reload), each within 5 s of A's "Transfer done".
  await expect(b.page.getByText(`₪0.25 from ${a.email}`)).toBeVisible({ timeout: 5_000 });
  const newest = b.page.getByRole('row').nth(1); // after the header (D10)
  await expect(newest).toContainText(a.email, { timeout: 5_000 });
  await expect(newest).toContainText('+₪0.25');
  await expect.poll(async () => agorot(await balance.textContent())).toBe(before + 25);
  const marked = await b.page.evaluate(() => (globalThis as Marked).noReload);
  expect(marked).toBe(true);
});

test("Log out closes the tab's socket (D131)", async ({ browser }) => {
  // It always waits 26 s (below) and took 28 to 30 s in local runs:
  // too close to Playwright's default of 30 s (WB-144).
  test.setTimeout(60_000);
  const b = await demoUser(browser);
  // The socket's requests and frames go through this page; after Log out,
  // a polling socket stops polling and a WebSocket closes.
  const polls: string[] = [];
  b.page.on('request', (r) => {
    if (r.url().includes('/api/socket.io/')) polls.push(r.url());
  });
  await b.page.getByRole('button', { name: 'Log out' }).click();
  await expect(b.page.getByText('You are logged out.')).toBeVisible();
  // WebSocket (dev, after the upgrade): each must close at once.
  for (const ws of b.sockets) {
    if (!ws.isClosed()) await ws.waitForEvent('close', { timeout: 5_000 });
  }
  // Polling (the deploy): a live socket polls at least every 25 s, the
  // server's ping (docs/deploy.md step 7). A marker, not a sleep: the
  // count must not move across one whole ping cycle.
  const after = polls.length;
  await b.page.waitForTimeout(26_000);
  expect(polls.length).toBe(after);
});
