import React from 'react';
import ReactDOM from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ParentRsvpPage } from './components/ParentRsvpPage';
import './index.css';

declare global {
  interface Window {
    __APP_BOOT_TS__?: number;
  }
}

function dismissSplashScreen() {
  const splash = document.getElementById('app-splash');
  if (!splash) return;

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const minDisplayMs = prefersReducedMotion ? 0 : 240;
  const elapsed =
    typeof performance !== 'undefined' && typeof window.__APP_BOOT_TS__ === 'number'
      ? Math.max(0, performance.now() - window.__APP_BOOT_TS__)
      : minDisplayMs;
  const remaining = Math.max(0, minDisplayMs - elapsed);

  window.setTimeout(() => {
    splash.classList.add('app-splash--hide');
    window.setTimeout(() => {
      splash.remove();
    }, prefersReducedMotion ? 100 : 260);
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
        <ParentRsvpPage
          pollId={rsvpPollParam}
          preselectedPlayerId={rsvpPlayerParam}
          isGuestMode={rsvpIsGuestParam}
        />
      </ErrorBoundary>
    </React.StrictMode>
  );
  requestAnimationFrame(() => {
    dismissSplashScreen();
  });
}
