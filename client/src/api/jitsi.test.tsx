// loadJitsi: one script tag per page, and a failed load can be tried again.
// It needs a DOM, so it runs with the page tests (D109).
import { afterEach, expect, it } from 'vitest';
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
    dispose() {}
  }
  window.JitsiMeetExternalAPI = Fake; // the script does this
  tags()[0]?.dispatchEvent(new Event('load'));
  expect(await first).toBe(Fake);
  expect(await second).toBe(Fake);
  expect(await loadJitsi('app')).toBe(Fake); // loaded already: no new tag
  expect(tags()).toHaveLength(1);
});
