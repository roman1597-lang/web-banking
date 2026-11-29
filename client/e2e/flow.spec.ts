// The phase-5 E2E path (D8, D108; PROGRESS done-when). Sign-up stops at
// the passcode step: the code goes to Ethereal, which never delivers
// (D67). The seed sender logs in, sends ₪10.50, sees it, and logs out.
// Selectors are roles and labels, never styling classes; no fixed waits.
// Deployed (D113): the accounts come from e2e/deployed.env, which
// playwright.config.ts loads and checks; locally, start-api.mjs's seeds.
import { expect, test } from '@playwright/test';

const env = process.env;
const DEPLOYED = env.E2E_DEPLOYED === '1';
const SENDER = env.E2E_SENDER_EMAIL ?? 'sender@example.com';
const RECEIVER = env.E2E_RECEIVER_EMAIL ?? 'receiver@example.com';
const PASSWORD = env.E2E_SENDER_PASSWORD ?? 'e2e seed password only';

// "₪5,432.10" -> 543210: digits only, no float (D4).
const agorot = (text: string | null) => Number((text ?? '').replace(/[^\d]/g, ''));

test('sign up reaches the passcode step (rows 1a, 2a)', async ({ page }) => {
  // Deployed mail reaches only his Resend address, once (D112, D123): he
  // checks sign-up there by hand; a run here would get 422 or 409.
  test.skip(DEPLOYED, 'deployed: sign-up is checked by hand (D113)');
  const email = `e2e-${Date.now()}@example.com`;
  await page.goto('/signup');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a long e2e password');
  await page.getByLabel('Phone').fill('+972501234567');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(`We sent a 6-digit passcode to ${email}.`)).toBeVisible();
  await expect(page).toHaveURL(/\/signup\/passcode$/);
});

test('log in, send ₪10.50, see it, log out (rows 4a, 3b-c, 5a-c, 3d, 3a)', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(SENDER);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  // The balance is the only amount with no sign in front.
  const balance = page.getByText(/^₪[\d,]+\.\d{2}$/);
  await expect(balance).toBeVisible();
  const before = agorot(await balance.textContent());

  await page.getByRole('link', { name: 'Send money' }).click();
  await page.getByLabel('To (email)').fill(RECEIVER);
  await page.getByLabel('Amount (₪)').fill('10.50');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Transfer done')).toBeVisible();
  await expect(page.getByText('-₪10.50')).toBeVisible();

  await page.getByRole('link', { name: 'Back to dashboard' }).click();
  const newest = page.getByRole('row').nth(1); // after the header; newest first (D10)
  await expect(newest).toContainText(RECEIVER);
  await expect(newest).toContainText('-₪10.50');
  expect(agorot(await balance.textContent())).toBe(before - 1050);

  // Log out clears both cookies (3d); then the dashboard URL lands on Login.
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByText('You are logged out.')).toBeVisible();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Log in again.')).toBeVisible();
});
