// The logged-in frame (Dashboard, Transfer): the blue app bar with the
// brand, the user's email and Log out, then the page in a 960 px column.
import { AppBar, Box, Button, Toolbar, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { ApiError, api } from '../api/http';

export function AppLayout(props: { email: string | null; children: ReactNode }) {
  const navigate = useNavigate();

  // Row 3d: logout clears both cookies (204). A 401 means they were gone
  // already; Login says so. Anything else: back to Login without a notice.
  async function logOut() {
    try {
      await api('/auth/logout', { method: 'POST' });
      navigate('/login', { replace: true, state: { notice: 'loggedOut' } });
    } catch (err) {
      const gone = err instanceof ApiError && err.code === 'NOT_LOGGED_IN';
      navigate('/login', {
        replace: true,
        state: gone ? { notice: 'notLoggedIn' } : null,
      });
    }
  }

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'grey.100' }}>
      <AppBar position="static" elevation={0}>
        <Toolbar>
          <Typography variant="h6" sx={{ flexGrow: 1 }}>
            Web Banking
          </Typography>
          {props.email && (
            <Typography variant="body2" sx={{ mr: 2 }}>
              {props.email}
            </Typography>
          )}
          <Button color="inherit" variant="outlined" onClick={logOut}>
            Log out
          </Button>
        </Toolbar>
      </AppBar>
      <Box sx={{ maxWidth: 960, mx: 'auto', mt: 6, px: 2 }}>{props.children}</Box>
    </Box>
  );
}
