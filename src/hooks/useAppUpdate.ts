import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export type UpdateCheckOutcome = 'update_found' | 'up_to_date' | 'offline' | 'unsupported';

const AUTO_CHECK_COOLDOWN_MS = 10_000;
const PERIODIC_CHECK_INTERVAL_MS = 5 * 60_000;
const LAST_RELOADED_BUILD_KEY = 'jtt_last_reloaded_build_id';
const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : '';

const isUserTyping = (): boolean => {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return (el as HTMLElement).isContentEditable === true;
};

const readLastReloadedBuild = (): string => {
  try {
    return window.sessionStorage.getItem(LAST_RELOADED_BUILD_KEY) || '';
  } catch {
    return '';
  }
};

const markReloadedBuild = (buildId: string): void => {
  try {
    if (buildId) {
      window.sessionStorage.setItem(LAST_RELOADED_BUILD_KEY, buildId);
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

export function useAppUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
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
    window.location.reload();
  }, []);

  const activateWaitingOrReload = useCallback(
    async (buildId?: string) => {
      if (typeof window === 'undefined' || reloadingRef.current) return;
      const targetBuild = buildId || pendingBuildIdRef.current || '';
      if (targetBuild) {
        markReloadedBuild(targetBuild);
      }
      setIsUpdating(true);

      const fallbackTimer = window.setTimeout(() => {
        triggerSafeReload(targetBuild);
      }, 1200);

      try {
        let reg = registrationRef.current;
        if (!reg && 'serviceWorker' in navigator) {
          reg = (await navigator.serviceWorker.getRegistration()) || null;
          if (reg) registrationRef.current = reg;
        }
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
        if (updateSWRef.current) {
          await updateSWRef.current(true);
        } else {
          window.clearTimeout(fallbackTimer);
          triggerSafeReload(targetBuild);
        }
      } catch {
        window.clearTimeout(fallbackTimer);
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

      const alreadyReloadedThisBuild =
        Boolean(remoteBuildId) && readLastReloadedBuild() === remoteBuildId;
      if (autoReloadWhenIdle && !alreadyReloadedThisBuild && !isUserTyping()) {
        void activateWaitingOrReload(remoteBuildId);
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
      const alreadyReloadedThisBuild =
        Boolean(buildId) && readLastReloadedBuild() === buildId;
      if (!alreadyReloadedThisBuild && !isUserTyping()) {
        triggerSafeReload(buildId);
      } else {
        setUpdateAvailable(true);
      }
    };

    const watchRegistration = (registration: ServiceWorkerRegistration) => {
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

      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          handleNewVersionDetected(undefined, true);
        },
        onRegisteredSW(_swUrl, registration) {
          if (!registration || disposed) return;
          watchRegistration(registration);
          void registration.update().catch(() => {
            // Ignore transient network errors on initial check
          });
        }
      });

      updateSWRef.current = updateSW;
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
          await waitForInstallingWorker(reg.installing, 6000);
        }
        handleNewVersionDetected(remoteBuildId, true);
      }
    };

    // Check immediately on mount (catches updates when resuming or opening from home screen)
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
        await waitForInstallingWorker(reg.installing, 10_000);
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
    await activateWaitingOrReload();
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
