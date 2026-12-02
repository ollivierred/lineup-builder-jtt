import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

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

const rootEl = document.getElementById('root');
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  );
  requestAnimationFrame(() => {
    dismissSplashScreen();
  });
}
