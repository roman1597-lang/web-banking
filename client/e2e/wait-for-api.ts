// Deployed runs only (D118): Render's free instance sleeps after 15 idle
// minutes and wakes in about a minute. Poll the health route (D121) until
// it answers 200, so the first test does not time out on the wake-up.
const LIMIT_MS = 120_000; // give up after 2 minutes
const EVERY_MS = 5_000; // ask again every 5 s

// Playwright runs a global setup's default export once, before any test.
export default async function waitForApi(): Promise<void> {
  const url = `${process.env.E2E_API_URL}/api/health`;
  const deadline = Date.now() + LIMIT_MS;
  for (;;) {
    try {
      // `AbortSignal.timeout` = stop one try that hangs after 10 s.
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (res.ok) return;
    } catch {
      // Not up yet (connection refused or timed out): ask again below.
    }
    if (Date.now() > deadline) {
      throw new Error(`${url} did not answer 200 within 2 minutes`);
    }
    // A pause between polls of a condition, not a fixed wait for a result.
    await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
  }
}
