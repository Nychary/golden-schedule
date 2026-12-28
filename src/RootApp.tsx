import { useSyncExternalStore } from 'react';
import { App } from './App';
import { PublicScheduleView } from './PublicScheduleView';
import { parsePublicScheduleRoute } from './publicScheduleRoute';

/**
 * Chooses between the private application and the public schedule by the address. Opening a public link
 * in a tab that already runs the site changes only the hash, without a reload, so the hash is watched.
 */
export function RootApp() {
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash);
  const route = parsePublicScheduleRoute(hash);

  return route.mode === 'public' ? <PublicScheduleView token={route.token} /> : <App />;
}

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}
