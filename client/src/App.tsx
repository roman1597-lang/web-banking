// The app shell: MUI's default theme (8 px spacing, Roboto) and the routes
// (D104: React Router, declarative mode). Dashboard and Transfer sit
// behind the login guard; their pages arrive in the next PRs.
import {
  CssBaseline,
  ThemeProvider,
  Typography,
  createTheme,
} from '@mui/material';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { RequireLogin, useAccount } from './auth/RequireLogin';
import { AppLayout } from './components/AppLayout';
import { AuthCard } from './components/AuthCard';
import { Login } from './pages/Login';
import { SignUpStep, SignupFlow } from './pages/Registration';

const theme = createTheme();

// Until the real pages land: the frame and the page's name.
function Placeholder(props: { name: string }) {
  const account = useAccount();
  return (
    <AppLayout email={account.email}>
      <Typography variant="h5">{props.name}</Typography>
    </AppLayout>
  );
}

export function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<SignupFlow />}>
            <Route index element={<SignUpStep />} />
            {/* Step 2, the passcode, arrives in the next PR. */}
            <Route
              path="passcode"
              element={
                <AuthCard step="Step 2 of 2" heading="Enter your passcode">
                  {null}
                </AuthCard>
              }
            />
          </Route>
          <Route
            path="/dashboard"
            element={
              <RequireLogin>
                <Placeholder name="Dashboard" />
              </RequireLogin>
            }
          />
          <Route
            path="/transfer"
            element={
              <RequireLogin>
                <Placeholder name="Send money" />
              </RequireLogin>
            }
          />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}
