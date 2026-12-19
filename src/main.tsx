import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { attemptChunkReload, lazyWithRetry } from './utils/lazyWithRetry';
import './index.css';

const App = lazyWithRetry(() => import('./App'));
const ParentRsvpPage = lazyWithRetry(() =>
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
    if (attemptChunkReload()) {
      event.preventDefault();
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
const rsvpGuestRaw = (searchParams?.get('guest') || '').trim().toLowerCase();
const rsvpIsGuestParam = rsvpGuestRaw === '1' || rsvpGuestRaw === 'true' || rsvpGuestRaw === 'yes';

const rootEl = document.getElementById('root');
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <ErrorBoundary>
        <Suspense fallback={null}>
          {rsvpPollParam ? (
            <ParentRsvpPage
              pollId={rsvpPollParam}
              preselectedPlayerId={rsvpPlayerParam}
              isGuestMode={rsvpIsGuestParam}
            />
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
