import React from 'react';
import ReactDOM from 'react-dom/client';
import { parsePublicScheduleRoute } from './publicScheduleRoute';
import { RootApp } from './RootApp';
import '@fontsource/golos-text/cyrillic-400.css';
import '@fontsource/golos-text/cyrillic-600.css';
import '@fontsource/golos-text/cyrillic-700.css';
import '@fontsource/golos-text/latin-400.css';
import '@fontsource/golos-text/latin-600.css';
import '@fontsource/golos-text/latin-700.css';
import '@fontsource/philosopher/cyrillic-700.css';
import '@fontsource/philosopher/latin-700.css';
import '@fontsource/yeseva-one/cyrillic-400.css';
import '@fontsource/yeseva-one/latin-400.css';
import './styles.css';
import './themes.css';
import './views.css';
import { applyTheme, DEFAULT_THEME, getDayTheme, readStoredTheme } from './theme';

// Applied before the first render, so the page does not flash in the wrong theme.
const isPublicPage = parsePublicScheduleRoute(window.location.hash).mode === 'public';
applyTheme(isPublicPage ? DEFAULT_THEME : getDayTheme(readStoredTheme()));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootApp />
  </React.StrictMode>,
);
