// NoticesProvider (D131): one socket per tab, for the account logged in
// now. Run once (D109):  npx vitest run --config vitest.pages.config.ts
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { type Notices, NoticesProvider, useNotices } from './Notices';

// The socket logic as spies: each start returns its own `stop`.
const started = vi.hoisted(() => ({ emails: [] as string[], stops: [] as Array<() => void>, endCall: (_id: string) => {} }));
vi.mock('../api/notices', () => ({
  noticeText: () => null,
  openSocket: () => ({}), // never connects: startNotices is a spy
  startNotices: vi.fn((deps: { onCallEnded: (id: string) => void }) => {
    started.endCall = deps.onCallEnded;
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

  it("reload calls each page's reload, until that page unsubscribes", () => {
    let notices: Notices | undefined;
    function Grab() {
      notices = useNotices();
      return null;
    }
    render(<NoticesProvider><Grab /></NoticesProvider>);
    const page = vi.fn();
    const stop = notices?.onReload(page);
    notices?.reload(); // the assistant moved money (phase 9)
    stop?.();
    notices?.reload();
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('call:ended reaches the page, until it unsubscribes (D209)', () => {
    const page = vi.fn();
    let stop: (() => void) | undefined;
    function Grab() {
      const notices = useNotices();
      useEffect(() => {
        stop = notices.onCallEnded(page);
        notices.online('a@example.com');
      }, [notices]);
      return null;
    }
    render(<NoticesProvider><Grab /></NoticesProvider>);
    started.endCall('c1');
    stop?.();
    started.endCall('c2');
    expect(page.mock.calls).toEqual([['c1']]);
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
