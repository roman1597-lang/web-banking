// Two users, two browsers (phase 7, D131): A sends money, and B's open
// dashboard shows it within 5 s, with no reload: the toast, the newest
// row and the balance. Two demo accounts (D125) on dev and on the deploy:
// a demo account sends only to demo accounts, and on the deploy only one
// real account can sign up (D112). Each browser context is a separate
// browser profile: its own cookies, so two logins at once.
import { expect, test, type Browser, type Page } from '@playwright/test';

// "₪1,234.50" -> 123450 agorot (digits only).
const agorot = (text: string | null) => Number((text ?? '').replace(/[^\d]/g, ''));

/** A new browser profile on a new demo account's dashboard. */
async function demoUser(browser: Browser): Promise<{ page: Page; email: string }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByRole('button', { name: 'Try the demo' }).click();
  // The header shows the account's email (demo- and 16 hex digits).
  const email = page.getByText(/^demo-[0-9a-f]{16}@example\.com$/);
  await expect(email).toBeVisible({ timeout: 30_000 }); // a cold start
  return { page, email: (await email.textContent()) ?? '' };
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
