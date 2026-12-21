// The app shell: the theme (D111: MUI's default, or the Y2K parody) and
// the routes (D104: React Router, declarative mode). Dashboard, Transfer
// and Talk to support sit behind the login guard; `/` is the front door.
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router';
import { RequireLogin } from './auth/RequireLogin';
import { ChatDock, useChatAsker } from './components/ChatDock';
import { Dashboard, DashboardSkeleton } from './pages/Dashboard';
import { JoinCall } from './pages/JoinCall';
import { Login } from './pages/Login';
import { Support } from './pages/Support';
import { Transfer } from './pages/Transfer';
import { PasscodeStep } from './pages/Passcode';
import { SignUpStep, SignupFlow } from './pages/Registration';
import { NoticesProvider } from './auth/Notices';
import { ThemeModeProvider } from './theme/ThemeMode';

/** The signed-out pages: their chat is the visitor's (D140). */
function VisitorPages() {
  useChatAsker('visitor');
  return <Outlet />; // where React Router draws the page that matched
}

/** The route table; exported so a page test can render it. */
export const appRoutes = (
  <>
    {/* The mailed link to a support call (D205): no login, and outside the
        chat, whose button would cover the call on a phone. */}
    <Route path="/call" element={<JoinCall />} />
    {/* Around every page, so a page change keeps the chat panel (D18). */}
    <Route element={<ChatDock />}>
      <Route
        path="/"
        element={
          // The front door: logged in -> Dashboard; anyone else -> Login
          // with no banner, since a first visit's session did not "end".
          // Its own key, so /dashboard mounts a fresh guard (see below).
          <RequireLogin key="/" whenOut={<Navigate to="/login" replace />}>
            <Navigate to="/dashboard" replace />
          </RequireLogin>
        }
      />
      <Route element={<VisitorPages />}>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<SignupFlow />}>
          <Route index element={<SignUpStep />} />
          <Route path="passcode" element={<PasscodeStep />} />
        </Route>
      </Route>
      <Route
        path="/dashboard"
        element={
          // A key per page: React then mounts a new guard on each route
          // change, and it asks GET /api/account again. Without one, React
          // keeps one guard (same type, same place) with its old account.
          <RequireLogin key="/dashboard" loading={<DashboardSkeleton />}>
            <Dashboard />
          </RequireLogin>
        }
      />
      <Route
        path="/transfer"
        element={
          <RequireLogin key="/transfer">
            <Transfer />
          </RequireLogin>
        }
      />
      <Route
        path="/support"
        element={
          <RequireLogin key="/support">
            <Support />
          </RequireLogin>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </>
);

export function App() {
  return (
    <ThemeModeProvider>
      <BrowserRouter>
        {/* One notices socket per tab, kept across pages (D131). */}
        <NoticesProvider>
          <Routes>
            {appRoutes}
          </Routes>
        </NoticesProvider>
      </BrowserRouter>
    </ThemeModeProvider>
  );
}
