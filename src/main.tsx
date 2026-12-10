import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

const App = lazy(() => import('./App'));
const ParentRsvpPage = lazy(() =>
  import('./components/ParentRsvpPage').then((m) => ({ default: m.ParentRsvpPage }))
);

declare global {
  interface Window {
    __APP_BOOT_TS__?: number;
  }
}

if (typeof window !== 'undefined') {
  try {
    const bootUrl = new URL(window.location.href);
    if (bootUrl.searchParams.has('_v')) {
      bootUrl.searchParams.delete('_v');
      window.history.replaceState(null, '', bootUrl.toString());
    }
  } catch {
    // Ignore history restrictions
  }

  window.addEventListener('vite:preloadError', (event) => {
    const key = 'jtt_preload_reload_ts';
    try {
      const last = Number(window.sessionStorage.getItem(key) || '0');
      if (Date.now() - last > 15_000) {
        event.preventDefault();
        window.sessionStorage.setItem(key, String(Date.now()));
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('_v', Date.now().toString(36));
        window.location.replace(nextUrl.toString());
      }
    } catch {
      // Ignore storage errors
    }
  });
}

function dismissSplashScreen() {
  const splash = document.getElementById('app-splash');
  if (!splash) return;

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const minDisplayMs = prefersReducedMotion ? 0 : 450;
  const elapsed =
    typeof performance !== 'undefined' && typeof window.__APP_BOOT_TS__ === 'number'
      ? Math.max(0, performance.now() - window.__APP_BOOT_TS__)
      : minDisplayMs;
  const remaining = Math.max(0, minDisplayMs - elapsed);

  window.setTimeout(() => {
    splash.classList.add('app-splash--hide');
    window.setTimeout(() => {
      splash.remove();
    }, prefersReducedMotion ? 140 : 320);
  }, remaining);
}

const searchParams =
  typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
const rsvpPollParam =
  searchParams?.get('r')?.trim() || searchParams?.get('rsvp')?.trim() || '';
const rsvpPlayerParam = searchParams?.get('p')?.trim() || '';

const rootEl = document.getElementById('root');
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <ErrorBoundary>
        <Suspense fallback={null}>
          {rsvpPollParam ? (
            <ParentRsvpPage pollId={rsvpPollParam} preselectedPlayerId={rsvpPlayerParam} />
          ) : (
            <App />
          )}
        </Suspense>
      </ErrorBoundary>
    </React.StrictMode>
  );
  requestAnimationFrame(() => {
    dismissSplashScreen();
  });
}
