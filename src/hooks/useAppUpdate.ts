import { useCallback, useEffect, useRef, useState } from 'react';

export type UpdateCheckOutcome = 'update_found' | 'up_to_date' | 'offline' | 'unsupported';

const AUTO_CHECK_COOLDOWN_MS = 3_000;
const PERIODIC_CHECK_INTERVAL_MS = 60_000;
const RELOAD_RETRY_COOLDOWN_MS = 30_000;
const LAST_RELOADED_BUILD_KEY = 'jtt_last_reloaded_build_v2';
const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : '';

const isUserTyping = (): boolean => {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return (el as HTMLElement).isContentEditable === true;
};

const wasRecentlyReloadedForBuild = (buildId: string): boolean => {
  if (!buildId) return false;
  try {
    const raw = window.sessionStorage.getItem(LAST_RELOADED_BUILD_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { id?: string; ts?: number };
    return (
      parsed.id === buildId &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < RELOAD_RETRY_COOLDOWN_MS
    );
  } catch {
    return false;
  }
};

const markReloadedBuild = (buildId: string): void => {
  try {
    if (buildId) {
      window.sessionStorage.setItem(
        LAST_RELOADED_BUILD_KEY,
        JSON.stringify({ id: buildId, ts: Date.now() })
      );
    }
  } catch {
    // Ignore storage restriction errors
  }
};

const fetchRemoteBuildId = async (): Promise<string | null> => {
  if (!import.meta.env.PROD || !CURRENT_BUILD_ID) return null;
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' }
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { buildId?: unknown };
    return typeof data?.buildId === 'string' && data.buildId.trim() ? data.buildId.trim() : null;
  } catch {
    return null;
  }
};

const waitForInstallingWorker = (worker: ServiceWorker, timeoutMs = 8000): Promise<void> =>
  new Promise<void>((resolve) => {
    if (worker.state === 'installed' || worker.state === 'activated' || worker.state === 'redundant') {
      resolve();
      return;
    }
    const timeout = window.setTimeout(() => {
      worker.removeEventListener('statechange', onStateChange);
      resolve();
    }, timeoutMs);
    const onStateChange = () => {
      if (worker.state === 'installed' || worker.state === 'activated' || worker.state === 'redundant') {
        window.clearTimeout(timeout);
        worker.removeEventListener('statechange', onStateChange);
        resolve();
      }
    };
    worker.addEventListener('statechange', onStateChange);
  });

const waitForControllerChange = (timeoutMs = 1800): Promise<boolean> =>
  new Promise<boolean>((resolve) => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      resolve(false);
      return;
    }
    const timeout = window.setTimeout(() => {
      navigator.serviceWorker.removeEventListener('controllerchange', onChange);
      resolve(false);
    }, timeoutMs);
    const onChange = () => {
      window.clearTimeout(timeout);
      navigator.serviceWorker.removeEventListener('controllerchange', onChange);
      resolve(true);
    };
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
  });

/**
 * Clears ONLY Service Worker HTTP asset caches (never localStorage, IndexedDB, or Firebase Auth)
 * so an older CacheFirst service worker can never trap a reload on stale HTML.
 */
const purgeStaleSwCaches = async (registration: ServiceWorkerRegistration | null): Promise<void> => {
  try {
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith('workbox-precache') ||
              key.startsWith('jtt-html-pages-') ||
              key.startsWith('jtt-runtime-assets-')
          )
          .map((key) => caches.delete(key))
      );
    }
  } catch {
    // Ignore CacheStorage errors in restricted environments
  }

  try {
    if (registration) {
      await registration.unregister();
    }
  } catch {
    // Ignore unregister errors
  }
};

export function useAppUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastAutoCheckRef = useRef<number>(0);
  const pendingBuildIdRef = useRef<string>('');
  const reloadingRef = useRef<boolean>(false);

  const triggerSafeReload = useCallback((buildId?: string) => {
    if (typeof window === 'undefined' || reloadingRef.current) return;
    const targetBuild = buildId || pendingBuildIdRef.current || '';
    if (targetBuild) {
      markReloadedBuild(targetBuild);
    }
    reloadingRef.current = true;
    setIsUpdating(true);
    try {
      // Navigate with a cache-busting query param so GitHub Pages CDN (max-age=600)
      // and Android Chrome HTTP disk cache never serve a stale index.html.
      // main.tsx strips `_v` from the address bar immediately on boot.
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('_v', targetBuild || Date.now().toString(36));
      window.location.replace(nextUrl.toString());
    } catch {
      window.location.reload();
    }
  }, []);

  const activateWaitingOrReload = useCallback(
    async (buildId?: string, forceFreshShell = false) => {
      if (typeof window === 'undefined' || reloadingRef.current) return;
      const targetBuild = buildId || pendingBuildIdRef.current || '';
      setIsUpdating(true);

      try {
        let reg = registrationRef.current;
        if (!reg && 'serviceWorker' in navigator) {
          reg = (await navigator.serviceWorker.getRegistration()) || null;
          if (reg) registrationRef.current = reg;
        }

        // Tell active SW to drop any cached HTML immediately
        try {
          reg?.active?.postMessage({ type: 'CLEAR_HTML_CACHE' });
        } catch {
          // Ignore postMessage errors
        }

        // First ask the browser for the latest sw.js (bypasses HTTP cache via updateViaCache: 'none')
        if (reg) {
          await reg.update().catch(() => undefined);
          if (reg.installing) {
            await waitForInstallingWorker(reg.installing, 5000);
          }
        }

        // If a new SW is waiting, activate it and wait briefly for controllerchange
        if (reg?.waiting) {
          const controllerSwappedPromise = waitForControllerChange(1800);
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          const swapped = await controllerSwappedPromise;
          if (swapped) {
            triggerSafeReload(targetBuild);
            return;
          }
        }

        // If a newer remote build is confirmed (or user manually tapped Update) and the old SW
        // did NOT swap yet, purge stale SW HTML/precache caches and unregister the old SW so
        // the reload is guaranteed to load the brand-new index.html directly from the network.
        const remoteDiffers =
          Boolean(targetBuild) && Boolean(CURRENT_BUILD_ID) && targetBuild !== CURRENT_BUILD_ID;
        if (forceFreshShell || remoteDiffers) {
          await purgeStaleSwCaches(reg);
        }

        triggerSafeReload(targetBuild);
      } catch {
        triggerSafeReload(targetBuild);
      }
    },
    [triggerSafeReload]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hasSW = 'serviceWorker' in navigator;
    let hadController = hasSW ? Boolean(navigator.serviceWorker.controller) : false;
    let disposed = false;

    const handleNewVersionDetected = (remoteBuildId?: string, autoReloadWhenIdle = true) => {
      if (disposed) return;
      if (remoteBuildId) {
        pendingBuildIdRef.current = remoteBuildId;
      }
      setUpdateAvailable(true);

      const recentlyReloaded = remoteBuildId ? wasRecentlyReloadedForBuild(remoteBuildId) : false;
      if (autoReloadWhenIdle && !recentlyReloaded && !isUserTyping()) {
        void activateWaitingOrReload(remoteBuildId, false);
      }
    };

    const handleControllerChange = () => {
      if (disposed) return;
      if (!hadController) {
        hadController = true;
        return;
      }
      if (reloadingRef.current) return;
      const buildId = pendingBuildIdRef.current;
      const recentlyReloaded = Boolean(buildId) && wasRecentlyReloadedForBuild(buildId);
      if (!recentlyReloaded && !isUserTyping()) {
        triggerSafeReload(buildId);
      } else {
        setUpdateAvailable(true);
      }
    };

    const watchRegistration = (registration: ServiceWorkerRegistration) => {
      if (registrationRef.current === registration) return;
      registrationRef.current = registration;
      if (registration.waiting) {
        handleNewVersionDetected(undefined, true);
      }
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            handleNewVersionDetected(undefined, true);
          }
        });
      });
    };

    if (hasSW) {
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

      // Register SW with updateViaCache: 'none' so GitHub Pages / CDN max-age headers
      // never delay service worker update checks on installed iOS/Android PWAs.
      const registerServiceWorker = async () => {
        try {
          if (import.meta.env.PROD) {
            const reg = await navigator.serviceWorker.register('./sw.js', {
              scope: './',
              updateViaCache: 'none'
            });
            if (disposed) return;
            watchRegistration(reg);
            void reg.update().catch(() => undefined);
          } else {
            const existing = await navigator.serviceWorker.getRegistration();
            if (existing && !disposed) {
              watchRegistration(existing);
            }
          }
        } catch {
          // Ignore transient registration errors (e.g. restricted iframe or offline first boot)
        }
      };

      void registerServiceWorker();
    }

    const runSilentCheck = async (force = false) => {
      if (disposed || !navigator.onLine) return;
      const now = Date.now();
      if (!force && now - lastAutoCheckRef.current < AUTO_CHECK_COOLDOWN_MS) return;
      lastAutoCheckRef.current = now;

      let reg = registrationRef.current;
      if (!reg && hasSW) {
        try {
          reg = (await navigator.serviceWorker.getRegistration()) || null;
          if (reg && !disposed) {
            watchRegistration(reg);
          }
        } catch {
          // Ignore registration lookup failures
        }
      }

      const [remoteBuildId] = await Promise.all([
        fetchRemoteBuildId(),
        reg ? reg.update().catch(() => undefined) : Promise.resolve(undefined)
      ]);

      if (disposed) return;

      if (reg?.waiting) {
        handleNewVersionDetected(remoteBuildId || undefined, true);
        return;
      }

      if (remoteBuildId && CURRENT_BUILD_ID && remoteBuildId !== CURRENT_BUILD_ID) {
        if (reg?.installing) {
          await waitForInstallingWorker(reg.installing, 5000);
        }
        handleNewVersionDetected(remoteBuildId, true);
      }
    };

    // Check immediately on mount (catches updates when opening or resuming from home screen)
    void runSilentCheck(true);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runSilentCheck(false);
      }
    };

    const handlePageShow = () => {
      void runSilentCheck(false);
    };

    const handleFocus = () => {
      void runSilentCheck(false);
    };

    const handleOnline = () => {
      void runSilentCheck(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runSilentCheck(false);
      }
    }, PERIODIC_CHECK_INTERVAL_MS);

    return () => {
      disposed = true;
      if (hasSW) {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      }
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [activateWaitingOrReload, triggerSafeReload]);

  const checkForUpdates = useCallback(async (): Promise<UpdateCheckOutcome> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return 'offline';
    }
    if (typeof window === 'undefined') {
      return 'unsupported';
    }

    const hasSW = 'serviceWorker' in navigator;
    if (!hasSW && !import.meta.env.PROD) {
      return 'unsupported';
    }

    setIsChecking(true);
    try {
      let reg = registrationRef.current;
      if (!reg && hasSW) {
        reg = (await navigator.serviceWorker.getRegistration()) || null;
        if (reg) registrationRef.current = reg;
      }

      if (reg?.waiting) {
        setUpdateAvailable(true);
        setLastCheckedAt(Date.now());
        return 'update_found';
      }

      const [remoteBuildId] = await Promise.all([
        fetchRemoteBuildId(),
        reg ? reg.update().catch(() => undefined) : Promise.resolve(undefined)
      ]);

      if (reg?.installing) {
        await waitForInstallingWorker(reg.installing, 8000);
      }

      setLastCheckedAt(Date.now());

      if (reg?.waiting) {
        if (remoteBuildId) pendingBuildIdRef.current = remoteBuildId;
        setUpdateAvailable(true);
        return 'update_found';
      }

      if (remoteBuildId && CURRENT_BUILD_ID && remoteBuildId !== CURRENT_BUILD_ID) {
        pendingBuildIdRef.current = remoteBuildId;
        setUpdateAvailable(true);
        return 'update_found';
      }

      return 'up_to_date';
    } catch {
      setLastCheckedAt(Date.now());
      return 'up_to_date';
    } finally {
      setIsChecking(false);
    }
  }, []);

  const applyUpdate = useCallback(async () => {
    await activateWaitingOrReload(pendingBuildIdRef.current || undefined, true);
  }, [activateWaitingOrReload]);

  return {
    updateAvailable,
    isChecking,
    isUpdating,
    lastCheckedAt,
    checkForUpdates,
    applyUpdate
  };
}
