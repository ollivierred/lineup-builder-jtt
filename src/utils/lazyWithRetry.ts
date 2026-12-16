import { lazy } from 'react';
import type { ComponentType, LazyExoticComponent } from 'react';

const RELOAD_STORAGE_KEY = 'jtt_preload_reload_ts';
const RELOAD_COOLDOWN_MS = 15_000;
const RETRY_DELAYS_MS = [300, 800];

export function isDynamicImportError(error: unknown): boolean {
  const raw =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  const msg = raw.toLowerCase();
  return (
    msg.includes('dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('chunkloaderror') ||
    msg.includes('loading chunk') ||
    msg.includes('unable to preload css') ||
    msg.includes('failed to fetch module')
  );
}

export function attemptChunkReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_STORAGE_KEY) || '0');
    if (Date.now() - last <= RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_STORAGE_KEY, String(Date.now()));
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('_v', Date.now().toString(36));
    window.location.replace(nextUrl.toString());
    return true;
  } catch {
    return false;
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function retryDynamicImport<T>(
  importer: () => Promise<T>,
  retryDelays: number[] = RETRY_DELAYS_MS
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    try {
      return await importer();
    } catch (error) {
      lastError = error;
      if (!isDynamicImportError(error) || attempt === retryDelays.length) {
        break;
      }
      await wait(retryDelays[attempt]);
    }
  }
  throw lastError;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(() =>
    retryDynamicImport(importer).catch((error) => {
      if (isDynamicImportError(error) && attemptChunkReload()) {
        // Hold Suspense while the browser navigates to the fresh bundle
        return new Promise<{ default: T }>(() => {});
      }
      throw error;
    })
  );
}
