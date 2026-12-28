import React from 'react';
import ReactDOM from 'react-dom/client';
import { parsePublicScheduleRoute } from './publicScheduleRoute';
import { RootApp } from './RootApp';
import './styles.css';
import { applyTheme, readStoredTheme } from './theme';

// Applied before the first render, so the page does not flash in the wrong theme.
const isPublicPage = parsePublicScheduleRoute(window.location.hash).mode === 'public';
applyTheme(isPublicPage ? 'light' : readStoredTheme());

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootApp />
  </React.StrictMode>,
);
