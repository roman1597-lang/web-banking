// The client's entry point: React renders <App /> into index.html's #root.
// Roboto is the font the designs use (docs/design.md, section 3).
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/500.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
