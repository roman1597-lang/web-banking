// loadJitsi: one script tag per page, and a failed load can be tried again.
// It needs a DOM, so it runs with the page tests (D109).
import { afterEach, expect, it, vi } from 'vitest';
import { loadJitsi } from './jitsi';

const tags = () => [...document.querySelectorAll('script')];
afterEach(() => {
  delete window.JitsiMeetExternalAPI;
  tags().forEach((tag) => tag.remove());
});

it('a failed load rejects and leaves nothing; the next one loads once', async () => {
  const failed = loadJitsi('app');
  expect(tags()[0]?.src).toBe('https://8x8.vc/app/external_api.js');
  tags()[0]?.dispatchEvent(new Event('error'));
  await expect(failed).rejects.toThrow();
  expect(tags()).toHaveLength(0);

  const [first, second] = [loadJitsi('app'), loadJitsi('app')];
  expect(tags()).toHaveLength(1);
  class Fake {
    addListener() {}
    executeCommand() {}
    dispose() {}
  }
  window.JitsiMeetExternalAPI = Fake; // the script does this
  tags()[0]?.dispatchEvent(new Event('load'));
  expect(await first).toBe(Fake);
  expect(await second).toBe(Fake);
  expect(await loadJitsi('app')).toBe(Fake); // loaded already: no new tag
  expect(tags()).toHaveLength(1);
});

it('a script that hangs counts as failed after 20 seconds', async () => {
  vi.resetModules(); // the first test's loaded script is remembered
  const { loadJitsi: load } = await import('./jitsi');
  vi.useFakeTimers();
  try {
    const slow = load('app');
    vi.advanceTimersByTime(19_999);
    expect(tags()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    await expect(slow).rejects.toThrow();
    expect(tags()).toHaveLength(0);
  } finally {
    vi.useRealTimers();
  }
});
