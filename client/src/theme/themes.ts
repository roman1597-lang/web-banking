// D111: the two MUI themes. classic = MUI's default light theme, the one
// the docs/design boards use (design.md, section 3). y2k = a parody of the
// 2000s web: Windows 98 grey bevels, a navy title bar, a starfield, Comic
// Sans and Times. CSS gradients draw it all, so no image files ship.
import { createTheme } from '@mui/material/styles';

export const classicTheme = createTheme({
  // design.md's page background; the layouts paint it (was grey.100).
  palette: { background: { default: '#f5f5f5' } },
});

const SERIF = '"Times New Roman", Times, serif';
const BEVEL = '2px outset #dfdfdf'; // a raised Windows 98 button edge

// Four dots of light per 200 px tile, repeated: the starfield.
const STARS = [
  'radial-gradient(1px 1px at 20px 30px, #ffffff, transparent)',
  'radial-gradient(1px 1px at 90px 120px, #ffff99, transparent)',
  'radial-gradient(2px 2px at 160px 60px, #ffffff, transparent)',
  'radial-gradient(1px 1px at 50px 170px, #99ffff, transparent)',
].join(', ');

// A yellow star cursor as an inline SVG (# is %23 in a data URL); the
// hotspot is its centre, 12 12.
const STAR_CURSOR =
  "url(\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24'>" +
  "<polygon points='12,1 15,9 23,9 17,14 19,23 12,18 5,23 7,14 1,9 9,9' " +
  "fill='%23ffff00' stroke='%23ff00ff'/></svg>\") 12 12, auto";

export const y2kTheme = createTheme({
  shape: { borderRadius: 0 }, // round corners came with Web 2.0
  palette: {
    primary: { main: '#000080' }, // navy: every link in 1999
    secondary: { main: '#ff00ff' },
    success: { main: '#008000' },
    error: { main: '#ff0000' },
    // transparent: the layouts' page box lets the body's stars through
    background: { default: 'transparent', paper: '#c0c0c0' },
    text: { secondary: '#404040' },
  },
  typography: {
    fontFamily: '"Comic Sans MS", "Comic Sans", "Chalkboard SE", cursive',
    h4: { fontFamily: SERIF, fontWeight: 700 },
    h5: { fontFamily: SERIF, fontWeight: 700 },
    h6: { fontFamily: SERIF, fontWeight: 700 },
    button: { textTransform: 'uppercase', fontWeight: 700 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: '#000033',
          backgroundImage: STARS,
          backgroundSize: '200px 200px',
          cursor: STAR_CURSOR, // buttons and links keep MUI's pointer
        },
        '::selection': { backgroundColor: '#ff00ff', color: '#ffff00' },
      },
    },
    MuiPaper: {
      styleOverrides: {
        outlined: {
          border: '3px ridge #ffffff',
          // The card's page heading ("Log in", "Send money") in WordArt.
          '& h1': {
            background: 'linear-gradient(90deg, #ff0000, #ff8000, #008000, #0000ff, #8000ff)',
            backgroundClip: 'text',
            WebkitBackgroundClip: 'text',
            color: 'transparent',
            fontStyle: 'italic',
          },
        },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: { backgroundImage: 'linear-gradient(90deg, #000080, #1084d0)' },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true, disableRipple: true },
      styleOverrides: {
        root: { border: BEVEL, '&:active': { borderStyle: 'inset' } },
        contained: {
          backgroundColor: '#c0c0c0',
          color: '#000080',
          '&:hover': { backgroundColor: '#ffff00' },
        },
      },
    },
    MuiOutlinedInput: { styleOverrides: { root: { backgroundColor: '#ffffff' } } },
    MuiTableRow: {
      styleOverrides: { root: { '&:nth-of-type(even)': { backgroundColor: '#e0e0ff' } } },
    },
  },
});
