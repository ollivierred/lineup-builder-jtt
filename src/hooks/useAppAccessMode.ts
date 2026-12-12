import type { User } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import { APP_ACCESS_MODE_KEY, APP_OWNER_EMAIL } from '../constants';
import type { AppAccessMode } from '../types';
import { readStorage, writeStorage } from '../utils/storage';
import { normalizeEmail } from '../utils/syncSignatures';
import { loadCloudSync, type ToastAction } from './useCloudSync';

const DEV_E2E_OPEN_MODE_KEY = 'jtt_dev_e2e_open_mode';

function isDevE2eOpenModeEnabled(): boolean {
  if (!import.meta.env.DEV || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(DEV_E2E_OPEN_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

function readCachedAccessMode(): AppAccessMode {
  if (isDevE2eOpenModeEnabled()) return 'open';
  const stored = readStorage<string>(APP_ACCESS_MODE_KEY, 'private');
  return stored === 'open' ? 'open' : 'private';
}

interface UseAppAccessModeParams {
  cloudUser: User | null;
  reportCloudError: (error: unknown) => void;
  showToast: (msg: string, action?: ToastAction) => void;
}

export function useAppAccessMode({
  cloudUser,
  reportCloudError,
  showToast
}: UseAppAccessModeParams) {
  const devE2eOpen = isDevE2eOpenModeEnabled();
  const [accessMode, setAccessMode] = useState<AppAccessMode>(() => readCachedAccessMode());
  const [isAccessModeLoaded, setIsAccessModeLoaded] = useState<boolean>(() => devE2eOpen);
  const [isUpdatingAccessMode, setIsUpdatingAccessMode] = useState(false);

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const reportCloudErrorRef = useRef(reportCloudError);
  reportCloudErrorRef.current = reportCloudError;

  const isAppOwner = Boolean(
    cloudUser?.emailVerified && normalizeEmail(cloudUser.email) === APP_OWNER_EMAIL
  );

  useEffect(() => {
    if (devE2eOpen) {
      setAccessMode('open');
      setIsAccessModeLoaded(true);
      return;
    }

    let cancelled = false;
    let unsub: (() => void) | null = null;

    // Fallback so an offline startup never blocks indefinitely on the loading screen
    const offlineFallbackTimer = setTimeout(() => {
      if (!cancelled) {
        setIsAccessModeLoaded(true);
      }
    }, 3000);

    loadCloudSync()
      .then(({ subscribeToAppAccessMode }) => {
        if (cancelled) return;
        unsub = subscribeToAppAccessMode(
          (mode) => {
            if (cancelled) return;
            clearTimeout(offlineFallbackTimer);
            setAccessMode(mode);
            writeStorage(APP_ACCESS_MODE_KEY, mode);
            setIsAccessModeLoaded(true);
          },
          () => {
            if (cancelled) return;
            clearTimeout(offlineFallbackTimer);
            setIsAccessModeLoaded(true);
          }
        );
      })
      .catch(() => {
        if (!cancelled) {
          clearTimeout(offlineFallbackTimer);
          setIsAccessModeLoaded(true);
        }
      });

    return () => {
      cancelled = true;
      clearTimeout(offlineFallbackTimer);
      if (unsub) unsub();
    };
  }, [devE2eOpen]);

  const handleSetAppAccessMode = async (nextMode: AppAccessMode) => {
    if (!isAppOwner || !cloudUser?.emailVerified || isUpdatingAccessMode) return;
    if (nextMode === accessMode) return;

    setIsUpdatingAccessMode(true);
    try {
      const { updateAppAccessMode } = await loadCloudSync();
      const saved = await updateAppAccessMode({
        mode: nextMode,
        actorUid: cloudUser.uid
      });
      setAccessMode(saved);
      writeStorage(APP_ACCESS_MODE_KEY, saved);
      showToastRef.current(
        saved === 'private'
          ? 'Private Club Mode enabled — invite required'
          : 'Open Coach Mode enabled — others can create their own workspace'
      );
    } catch (err) {
      reportCloudErrorRef.current(err);
    } finally {
      setIsUpdatingAccessMode(false);
    }
  };

  return {
    accessMode,
    isAccessModeLoaded: isAccessModeLoaded || isAppOwner,
    isAppOwner,
    isUpdatingAccessMode,
    handleSetAppAccessMode
  };
}
