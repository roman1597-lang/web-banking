// One notices socket per tab (D131), above the routes (App.tsx), so moving
// between pages keeps it. RequireLogin starts it once the account loads
// and registers its reload; Log out (AppLayout) and a session that ended
// stop it. The logic is in api/notices.ts; this file adds React and the
// toast (an MUI Snackbar: a small message at the bottom that hides itself;
// its content is an Alert, because the Snackbar's own content computes a
// colour from the theme's background, which the themes set to
// `transparent`: MUI throws on that, and the whole page went blank).
import { Alert, Snackbar } from '@mui/material';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { apiBase, refreshSession } from '../api/http';
import { noticeText, openSocket, startNotices } from '../api/notices';

/** What pages may do with the tab's socket. */
export interface Notices {
  /** Start it for `email`; a running socket of another account is
   * closed first (a new login in the same tab). */
  online(email: string): void;
  offline(): void; // close it (Log out, session over)
  /** Call `reload` on each notice and connect; returns the unsubscribe. */
  onReload(reload: () => void): () => void;
  /** Call `fn` with the call's id when support closes one (D209);
   * returns the unsubscribe. */
  onCallEnded(fn: (callId: string) => void): () => void;
  /** Calls every registered reload: money moved outside a page (the
   * assistant's transfer, phase 9). */
  reload(): void;
}

// Outside the provider (a page test renders pages alone): do nothing.
const noop: Notices = {
  online() {}, offline() {}, onReload: () => () => {}, onCallEnded: () => () => {}, reload() {},
};
const NoticesContext = createContext<Notices>(noop);

/** The tab's notices; a no-op outside NoticesProvider. */
export function useNotices(): Notices {
  return useContext(NoticesContext);
}

export function NoticesProvider(props: { children: ReactNode }) {
  const [toast, setToast] = useState<string | null>(null);
  // `useRef` = a box that survives re-renders without causing one.
  const running = useRef<{ stop(): void; email: string } | null>(null);
  const reloads = useRef(new Set<() => void>());
  const callEnds = useRef(new Set<(callId: string) => void>());
  // `useMemo(..., [])` = one object for the tab's whole life, so effects
  // that depend on it run once.
  const notices = useMemo<Notices>(() => {
    const reloadAll = () => reloads.current.forEach((reload) => reload());
    return {
      online(email) {
        // One socket per tab, for the account logged in now: user B
        // logging in where A never logged out must not get A's notices.
        if (running.current?.email === email) return;
        running.current?.stop();
        running.current = {
          email,
          ...startNotices({
            socket: openSocket(apiBase()),
            refresh: refreshSession,
            onNotice: (t) => {
              const text = noticeText(t);
              if (text) setToast(text);
            },
            onCallEnded: (callId) => callEnds.current.forEach((fn) => fn(callId)),
            reload: reloadAll,
          }),
        };
      },
      offline() {
        running.current?.stop();
        running.current = null;
      },
      reload: reloadAll,
      onCallEnded(fn) {
        callEnds.current.add(fn);
        return () => {
          callEnds.current.delete(fn);
        };
      },
      onReload(reload) {
        reloads.current.add(reload);
        return () => {
          reloads.current.delete(reload);
        };
      },
    };
  }, []);
  // The cleanup runs when the provider unmounts: no socket left behind.
  useEffect(() => () => notices.offline(), [notices]);
  return (
    <NoticesContext.Provider value={notices}>
      {props.children}
      <Snackbar
        open={toast !== null}
        autoHideDuration={6000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {/* `variant="filled"`: a solid box, readable over any page. */}
        <Alert severity="success" variant="filled" onClose={() => setToast(null)}>
          {toast}
        </Alert>
      </Snackbar>
    </NoticesContext.Provider>
  );
}
