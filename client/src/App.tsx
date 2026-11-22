// The app shell: MUI's default theme (8 px spacing, Roboto) and the routes
// (D104: React Router, declarative mode). Dashboard and Transfer sit
// behind the login guard.
import {
  CssBaseline,
  ThemeProvider,
  createTheme,
} from '@mui/material';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { RequireLogin } from './auth/RequireLogin';
import { Dashboard, DashboardSkeleton } from './pages/Dashboard';
import { Login } from './pages/Login';
import { Transfer } from './pages/Transfer';
import { PasscodeStep } from './pages/Passcode';
import { SignUpStep, SignupFlow } from './pages/Registration';

const theme = createTheme();

/** The route table; exported so a page test can render it. */
export const appRoutes = (
  <>
    <Route path="/login" element={<Login />} />
    <Route path="/signup" element={<SignupFlow />}>
      <Route index element={<SignUpStep />} />
      <Route path="passcode" element={<PasscodeStep />} />
    </Route>
    <Route
      path="/dashboard"
      element={
        <RequireLogin loading={<DashboardSkeleton />}>
          <Dashboard />
        </RequireLogin>
      }
    />
    <Route
      path="/transfer"
      element={
        <RequireLogin>
          <Transfer />
        </RequireLogin>
      }
    />
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </>
);

export function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <Routes>
          {appRoutes}
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}
