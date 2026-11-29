// NoticesProvider (D131): one socket per tab, for the account logged in
// now. Run once (D109):  npx vitest run --config vitest.pages.config.ts
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { NoticesProvider, useNotices } from './Notices';

// The socket logic as spies: each start returns its own `stop`.
const started = vi.hoisted(() => ({ emails: [] as string[], stops: [] as Array<() => void> }));
vi.mock('../api/notices', () => ({
  noticeText: () => null,
  openSocket: () => ({}), // never connects: startNotices is a spy
  startNotices: vi.fn(() => {
    const stop = vi.fn();
    started.stops.push(stop);
    return { stop };
  }),
}));

afterEach(() => {
  cleanup();
  started.stops.length = 0;
});

/** Calls `online` for each email in turn, as logins in one tab would. */
function Logins(props: { emails: string[] }) {
  const notices = useNotices();
  useEffect(() => {
    for (const email of props.emails) notices.online(email);
  }, [notices, props.emails]);
  return null;
}

describe('NoticesProvider', () => {
  it("same account: one socket; another account: the old one closes", () => {
    render(
      <NoticesProvider>
        <Logins emails={['a@example.com', 'a@example.com', 'b@example.com']} />
      </NoticesProvider>,
    );
    // a, a again (no new socket), then b: two sockets started,
    expect(started.stops).toHaveLength(2);
    // and a's was closed before b's opened.
    expect(started.stops[0]).toHaveBeenCalledTimes(1);
    expect(started.stops[1]).not.toHaveBeenCalled();
  });

  it('unmount closes the socket', () => {
    const view = render(
      <NoticesProvider>
        <Logins emails={['a@example.com']} />
      </NoticesProvider>,
    );
    view.unmount();
    expect(started.stops[0]).toHaveBeenCalledTimes(1);
  });
});
