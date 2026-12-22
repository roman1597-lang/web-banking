// The logged-in frame (Dashboard, Transfer, Talk to support): the blue app
// bar with the brand, the user's email, the theme switch (D111) and Log
// out, then the page in a 960 px column. The Y2K theme adds its parody frame and ads.
import { AppBar, Box, Button, Toolbar, Typography } from '@mui/material';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { ApiError, api } from '../api/http';
import { sloganFor } from '../theme/slogans';
import { ThemeToggle } from '../theme/ThemeMode';
import { Y2kAds } from '../theme/Y2kAds';
import { Y2kBottom, Y2kTop } from '../theme/Y2kChrome';
import { PresentedBy } from '../theme/Y2kSponsored';
import { ErrorBanner } from './ErrorBanner';
import { useNotices } from '../auth/Notices';

export function AppLayout(props: {
  email: string | null;
  page?: string; // picks the Y2K slogan ("Dashboard", "Send money")
  noPopUps?: boolean; // during a call: nothing may cover its buttons
  children: ReactNode;
}) {
  const navigate = useNavigate();
  // A failed logout (500, offline): the cookies may still be valid, so the
  // page stays and says so. Going to Login would look like a done logout.
  const [failed, setFailed] = useState<ApiError | null>(null);
  const notices = useNotices();

  // Row 3d: logout clears both cookies (204). A 401 means they were gone
  // already; Login says so. Anything else: a banner with Retry.
  async function logOut() {
    setFailed(null);
    try {
      await api('/auth/logout', { method: 'POST' });
      // D131: logged out, so the tab's socket closes; a logout that failed
      // keeps it, since the page stays up with its banner.
      notices.offline();
      navigate('/login', { replace: true, state: { notice: 'loggedOut' } });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NOT_LOGGED_IN') {
        notices.offline(); // already logged out: close it too
        navigate('/login', { replace: true, state: { notice: 'notLoggedIn' } });
        return;
      }
      // fetch throws a TypeError when offline: show it as a 500.
      setFailed(err instanceof ApiError ? err : new ApiError(0, 'INTERNAL_ERROR'));
    }
  }

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar position="static" elevation={0}>
        <Toolbar>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="h6" noWrap>
              Web Banking
            </Typography>
            <PresentedBy />
          </Box>
          {/* Phones hide the email: the brand, switch and Log out fill 375 px. */}
          {props.email && (
            <Typography variant="body2" sx={{ mr: 2, display: { xs: 'none', sm: 'block' } }}>
              {props.email}
            </Typography>
          )}
          <Box sx={{ mr: 1 }}>
            <ThemeToggle />
          </Box>
          <Button color="inherit" variant="outlined" onClick={logOut} sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
            Log out
          </Button>
        </Toolbar>
      </AppBar>
      <Box sx={{ maxWidth: 960, mx: 'auto', mt: 6, px: 2 }}>
        <Y2kTop slogan={sloganFor(props.page ?? '')} />
        {!props.noPopUps && <Y2kAds page={props.page ?? ''} />}
        {failed && (
          <ErrorBanner
            error={failed}
            action={
              <Button color="inherit" size="small" onClick={logOut}>
                Retry
              </Button>
            }
          />
        )}
        {props.children}
        <Y2kBottom />
      </Box>
    </Box>
  );
}
