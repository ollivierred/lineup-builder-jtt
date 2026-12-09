import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, firebaseApp, handleFirestoreError, OperationType } from '../firebase';
import type { NotificationPrefs } from './notifications';

/**
 * Firebase Cloud Messaging public Web Push certificate (VAPID public key).
 * This is a public client identifier safe to bundle in browser code.
 */
export const FIREBASE_WEB_PUSH_VAPID_KEY =
  (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined) ||
  'BD-wLO7LLILML-MDS8igOtQ-2YrU8e23pAX4CqDwKlICIEHt4TD3sGY5X2WJSCSccFXxhitEl_hddzVmZ4iUyL0';

const STORED_TOKEN_ID_KEY = 'jtt_fcm_token_id_v1';

export interface RegisterPushDeviceParams {
  userId: string;
  userEmail: string;
  workspaceOwnerId: string;
  prefs: NotificationPrefs;
}

export interface RegisterPushDeviceResult {
  ok: boolean;
  tokenId?: string;
  reason?: string;
}

function readStoredTokenId(): string {
  try {
    return window.localStorage.getItem(STORED_TOKEN_ID_KEY) || '';
  } catch {
    return '';
  }
}

function writeStoredTokenId(tokenId: string): void {
  try {
    if (tokenId) {
      window.localStorage.setItem(STORED_TOKEN_ID_KEY, tokenId);
    } else {
      window.localStorage.removeItem(STORED_TOKEN_ID_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

export function hasStoredFcmRegistration(): boolean {
  return Boolean(readStoredTokenId());
}

function detectDevicePlatform(): string {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent || '';
  const isStandalone =
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);

  if (isIOS) return isStandalone ? 'ios-pwa' : 'ios-web';
  if (isAndroid) return isStandalone ? 'android-pwa' : 'android-web';
  return isStandalone ? 'desktop-pwa' : 'web';
}

async function deriveTokenDocId(token: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const bytes = new TextEncoder().encode(token);
      const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(hashBuffer))
        .slice(0, 16)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `tok_${hex}`;
    }
  } catch {
    // Fall back to deterministic hash
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < token.length; i++) {
    const c = token.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x85ebca6b) >>> 0;
  }
  return `tok_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration('./');
    if (existing && (existing.active || existing.waiting || existing.installing)) {
      await navigator.serviceWorker.ready;
      return existing;
    }
    const readyReg = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000))
    ]);
    return readyReg;
  } catch {
    return null;
  }
}

export async function registerFcmDeviceToken(
  params: RegisterPushDeviceParams
): Promise<RegisterPushDeviceResult> {
  const { userId, userEmail, workspaceOwnerId, prefs } = params;
  const normalizedEmail = userEmail.trim().toLowerCase();

  if (!userId || !normalizedEmail || !workspaceOwnerId) {
    return { ok: false, reason: 'missing-auth' };
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { ok: false, reason: 'unsupported' };
  }
  if (Notification.permission !== 'granted') {
    return { ok: false, reason: 'permission-not-granted' };
  }
  if (!FIREBASE_WEB_PUSH_VAPID_KEY) {
    return { ok: false, reason: 'missing-vapid-key' };
  }

  try {
    const { isSupported, getMessaging, getToken } = await import('firebase/messaging');
    const supported = await isSupported().catch(() => false);
    if (!supported) {
      return { ok: false, reason: 'fcm-unsupported' };
    }

    const swReg = await getActiveServiceWorkerRegistration();
    if (!swReg) {
      return { ok: false, reason: 'no-service-worker' };
    }

    const messaging = getMessaging(firebaseApp);
    const token = await getToken(messaging, {
      vapidKey: FIREBASE_WEB_PUSH_VAPID_KEY,
      serviceWorkerRegistration: swReg
    });

    if (!token || token.length < 20 || token.length > 512) {
      return { ok: false, reason: 'empty-token' };
    }

    const tokenId = await deriveTokenDocId(token);
    const previousTokenId = readStoredTokenId();
    const tokenPath = `users/${userId}/pushTokens/${tokenId}`;
    const tokenRef = doc(db, 'users', userId, 'pushTokens', tokenId);
    const platform = detectDevicePlatform();

    try {
      const existingSnap = await getDoc(tokenRef);
      if (existingSnap.exists()) {
        await updateDoc(tokenRef, {
          workspaceOwnerId,
          token,
          rsvpUpdates: Boolean(prefs.rsvpUpdates),
          lineupDrops: Boolean(prefs.lineupDrops),
          urgentReminders: Boolean(prefs.urgentReminders),
          platform,
          updatedAt: serverTimestamp()
        });
      } else {
        await setDoc(tokenRef, {
          id: tokenId,
          ownerId: userId,
          ownerEmail: normalizedEmail,
          workspaceOwnerId,
          token,
          rsvpUpdates: Boolean(prefs.rsvpUpdates),
          lineupDrops: Boolean(prefs.lineupDrops),
          urgentReminders: Boolean(prefs.urgentReminders),
          platform,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
    } catch (firestoreErr) {
      handleFirestoreError(firestoreErr, OperationType.WRITE, tokenPath);
    }

    writeStoredTokenId(tokenId);

    // Prune stale rotated token document for this same device if token rotated
    if (previousTokenId && previousTokenId !== tokenId) {
      const oldRef = doc(db, 'users', userId, 'pushTokens', previousTokenId);
      await deleteDoc(oldRef).catch(() => undefined);
    }

    return { ok: true, tokenId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: message };
  }
}

export async function unregisterFcmDeviceToken(userId?: string | null): Promise<void> {
  const savedTokenId = readStoredTokenId();
  writeStoredTokenId('');

  if (userId && savedTokenId) {
    try {
      await deleteDoc(doc(db, 'users', userId, 'pushTokens', savedTokenId));
    } catch {
      // Ignore cleanup failures if token was already deleted or user signed out
    }
  }

  try {
    const { isSupported, getMessaging, deleteToken } = await import('firebase/messaging');
    const supported = await isSupported().catch(() => false);
    if (supported) {
      const messaging = getMessaging(firebaseApp);
      await deleteToken(messaging).catch(() => undefined);
    }
  } catch {
    // Ignore FCM token revocation errors on unsupported browsers
  }
}
