import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export type UpdateCheckOutcome = 'update_found' | 'up_to_date' | 'offline' | 'unsupported';

const AUTO_CHECK_COOLDOWN_MS = 60_000;

export function useAppUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastAutoCheckRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setUpdateAvailable(true);
      },
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          registrationRef.current = registration;
          if (registration.waiting) {
            setUpdateAvailable(true);
          }
        }
      }
    });

    updateSWRef.current = updateSW;

    const runSilentCheck = () => {
      if (!navigator.onLine) return;
      const now = Date.now();
      if (now - lastAutoCheckRef.current < AUTO_CHECK_COOLDOWN_MS) return;
      lastAutoCheckRef.current = now;
      const reg = registrationRef.current;
      if (reg) {
        void reg.update().catch(() => {
          // Ignore transient network errors during background check
        });
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runSilentCheck();
      }
    };

    window.addEventListener('online', runSilentCheck);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('online', runSilentCheck);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const checkForUpdates = useCallback(async (): Promise<UpdateCheckOutcome> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return 'offline';
    }
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return 'unsupported';
    }

    setIsChecking(true);
    try {
      let reg = registrationRef.current;
      if (!reg) {
        reg = (await navigator.serviceWorker.getRegistration()) || null;
        if (reg) registrationRef.current = reg;
      }

      if (!reg) {
        setLastCheckedAt(Date.now());
        return 'up_to_date';
      }

      if (reg.waiting) {
        setUpdateAvailable(true);
        setLastCheckedAt(Date.now());
        return 'update_found';
      }

      await reg.update();

      // If a new worker just started installing, wait briefly for it to reach 'installed'
      const installing = reg.installing;
      if (installing) {
        await new Promise<void>((resolve) => {
          const timeout = window.setTimeout(resolve, 4000);
          const onStateChange = () => {
            if (installing.state === 'installed' || installing.state === 'redundant') {
              window.clearTimeout(timeout);
              installing.removeEventListener('statechange', onStateChange);
              resolve();
            }
          };
          installing.addEventListener('statechange', onStateChange);
        });
      }

      setLastCheckedAt(Date.now());
      if (reg.waiting) {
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
    setIsUpdating(true);
    try {
      if (updateSWRef.current) {
        await updateSWRef.current(true);
      } else {
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  }, []);

  return {
    updateAvailable,
    isChecking,
    isUpdating,
    lastCheckedAt,
    checkForUpdates,
    applyUpdate
  };
}
