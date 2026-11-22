// The app shell: MUI's default theme (8 px spacing, Roboto) and the routes
// (D104: React Router, declarative mode). Pages arrive in later PRs; until
// then every path shows a placeholder.
import {
  CssBaseline,
  ThemeProvider,
  Typography,
  createTheme,
} from '@mui/material';
import { BrowserRouter, Route, Routes } from 'react-router';

const theme = createTheme();

export function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <Routes>
          <Route
            path="*"
            element={
              <Typography variant="h5" sx={{ m: 4 }}>
                Web Banking
              </Typography>
            }
          />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}
