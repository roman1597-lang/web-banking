// The login guard for Dashboard, Transfer and Talk to support. The login
// cookie is httpOnly, so JavaScript cannot see it: the guard asks GET /api/account.
// 200 shows the page; a failed refresh (SessionEnded) goes to Login with
// "Log in again.", or the demo text when the page held a demo (WB-126),
// or to `whenOut` (the front door's plain Login); any other error shows
// the 500 banner with Retry.
import { Alert, Button, LinearProgress } from '@mui/material';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { Navigate } from 'react-router';
import { bannerText } from '../api/errors';
import { SessionEnded, api } from '../api/http';
import type { components } from '../api/schema';
import { AppLayout } from '../components/AppLayout';
import { useChatAsker } from '../components/ChatDock';
import { useNotices } from './Notices';

export type Account = components['schemas']['Account'];

type Session = { account: Account; reload: () => void };
const SessionContext = createContext<Session | null>(null);

/** The logged-in account; only inside RequireLogin. */
export function useAccount(): Account {
  return useSession().account;
}

/** The account and `reload` (e.g. after a transfer). */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession() outside <RequireLogin>');
  return session;
}

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; account: Account }
  | { kind: 'out'; demo: boolean } // demo: the ended session was a demo
  | { kind: 'error' };

export function RequireLogin(props: {
  children: ReactNode;
  loading?: ReactNode; // what the page shows while the account loads
  whenOut?: ReactNode; // what a signed-out visitor gets instead
}) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0); // bumped by Retry and reload

  useEffect(() => {
    let live = true; // ignore an answer that arrives after the page left
    api<Account>('/account')
      .then((account) => live && setState({ kind: 'ready', account }))
      .catch((err: unknown) => {
        if (!live) return;
        // A session that ended always shows. Any other failure of a
        // background reload (a notice, a reconnect) keeps the page that
        // works, such as a half-filled form; only a first load shows the error.
        setState((prev) =>
          err instanceof SessionEnded
            ? { kind: 'out', demo: prev.kind === 'ready' && prev.account.demo }
            : prev.kind === 'ready'
              ? prev
              : { kind: 'error' },
        );
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  // The tab's chat panel: whose chat it shows (D140). Until the account is
  // known it is hidden: after a login, it would still be the visitor's.
  const account = state.kind === 'ready' ? state.account : null;
  useChatAsker(account && (account.demo ? 'demo' : 'account'), account?.email);
  // D131: the tab's notices socket starts once the account loads, and
  // stops when the session ends; each notice and connect reloads (D134).
  const notices = useNotices();
  useEffect(() => {
    if (state.kind === 'ready') notices.online(state.account.email);
    if (state.kind === 'out') notices.offline();
  }, [state, notices]);
  // The returned unsubscribe is the cleanup: a page that left stops
  // reloading.
  useEffect(() => notices.onReload(reload), [notices, reload]);

  if (state.kind === 'out')
    return (
      <>
        {props.whenOut ?? (
          <Navigate
            to="/login"
            replace
            state={{ notice: state.demo ? 'demoEnded' : 'sessionEnded' }}
          />
        )}
      </>
    );
  if (state.kind === 'loading')
    return <>{props.loading ?? <LinearProgress aria-label="Loading" />}</>;
  if (state.kind === 'error')
    return (
      <AppLayout email={null}>
        <Alert
          severity="error"
          action={
            <Button color="inherit" onClick={reload}>
              Retry
            </Button>
          }
        >
          {bannerText('INTERNAL_ERROR')}
        </Alert>
      </AppLayout>
    );
  return (
    <SessionContext.Provider value={{ account: state.account, reload }}>
      {props.children}
    </SessionContext.Provider>
  );
}
