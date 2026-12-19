import type { User } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { ACTIVE_WORKSPACE_KEY } from '../constants';
import type { AppState } from '../types';
import { clearAllScoreDrafts, readStorage, writeStorage } from '../utils/storage';
import {
  computeAllTeamSignatures,
  computeStateSignature,
  computeTeamSignature,
  computeWorkspaceMetaSignature,
  normalizeEmail
} from '../utils/syncSignatures';

let firebasePromise: Promise<typeof import('../firebase')> | null = null;
export const loadFirebase = () => {
  if (!firebasePromise) {
    firebasePromise = import('../firebase').catch((err) => {
      firebasePromise = null;
      throw err;
    });
  }
  return firebasePromise;
};

let cloudSyncPromise: Promise<typeof import('../utils/cloudSync')> | null = null;
export const loadCloudSync = () => {
  if (!cloudSyncPromise) {
    cloudSyncPromise = import('../utils/cloudSync').catch((err) => {
      cloudSyncPromise = null;
      throw err;
    });
  }
  return cloudSyncPromise;
};

let pushMessagingPromise: Promise<typeof import('../utils/pushMessaging')> | null = null;
export const loadPushMessaging = () => {
  if (!pushMessagingPromise) {
    pushMessagingPromise = import('../utils/pushMessaging').catch((err) => {
      pushMessagingPromise = null;
      throw err;
    });
  }
  return pushMessagingPromise;
};

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface UseCloudSyncParams {
  appState: AppState;
  appStateRef: MutableRefObject<AppState>;
  setAppState: Dispatch<SetStateAction<AppState>>;
  canSyncCloud?: boolean;
  canBootstrapOwnWorkspace?: boolean;
  showToast: (msg: string, action?: ToastAction) => void;
  onWorkspaceSwitched: () => void;
  onSignedOut?: () => void;
}

interface UnsyncedCheckBaseline {
  lastWorkspaceSig: string;
  lastPushedRawWorkspaceSig: string;
  lastTeamSigs: Map<string, string>;
  lastPushedRawTeamSigs: Map<string, string>;
  cloudTeamIds: Set<string>;
}

const hasUnsyncedLocalChanges = (
  localState: AppState,
  ownerFlag: boolean,
  baseline: UnsyncedCheckBaseline
): boolean => {
  const localWsSig = computeWorkspaceMetaSignature(localState, ownerFlag);
  if (
    localWsSig !== baseline.lastWorkspaceSig &&
    localWsSig !== baseline.lastPushedRawWorkspaceSig
  ) {
    return true;
  }
  for (let idx = 0; idx < localState.teams.length; idx++) {
    const t = localState.teams[idx];
    const sig = computeTeamSignature(t, idx);
    if (
      baseline.lastTeamSigs.get(t.id) !== sig &&
      baseline.lastPushedRawTeamSigs.get(t.id) !== sig
    ) {
      return true;
    }
  }
  if (localState.practiceSession) {
    const pSig = computeTeamSignature(localState.practiceSession, 99);
    if (
      baseline.lastTeamSigs.get(localState.practiceSession.id) !== pSig &&
      baseline.lastPushedRawTeamSigs.get(localState.practiceSession.id) !== pSig
    ) {
      return true;
    }
  }
  if (ownerFlag) {
    const localIds = new Set(localState.teams.map((t) => t.id));
    if (localState.practiceSession) localIds.add(localState.practiceSession.id);
    for (const cloudId of baseline.cloudTeamIds) {
      if (!localIds.has(cloudId)) return true;
    }
  }
  return false;
};

export function useCloudSync({
  appState,
  appStateRef,
  setAppState,
  canSyncCloud = true,
  canBootstrapOwnWorkspace = true,
  showToast,
  onWorkspaceSwitched,
  onSignedOut
}: UseCloudSyncParams) {
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isCloudBusy, setIsCloudBusy] = useState(false);
  const [fatalCloudError, setFatalCloudError] = useState<Error | null>(null);
  const [activeWorkspaceOwnerId, setActiveWorkspaceOwnerId] = useState<string | null>(
    () => readStorage<string>(ACTIVE_WORKSPACE_KEY, '') || null
  );

  const cloudReadyRef = useRef(false);
  const workspaceExistsRef = useRef(false);
  const cloudTeamIdsRef = useRef<Set<string>>(new Set());
  const editorEmailsRef = useRef<string[]>([]);
  const lastWorkspaceSigRef = useRef<string>('');
  const lastTeamSigsRef = useRef<Map<string, string>>(new Map());
  const lastPushedRawWorkspaceSigRef = useRef<string>('');
  const lastPushedRawTeamSigsRef = useRef<Map<string, string>>(new Map());
  const cloudSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPushingToCloudRef = useRef(false);
  const pendingPushAfterFlightRef = useRef(false);
  const forceImmediatePushRef = useRef(false);

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const onSignedOutRef = useRef(onSignedOut);
  onSignedOutRef.current = onSignedOut;

  const reportCloudError = (error: unknown) => {
    const msg = error instanceof Error ? error.message : String(error);
    if (
      msg.includes('Quota exceeded') ||
      msg.includes('Missing or insufficient permissions') ||
      msg.includes('permission-denied')
    ) {
      setFatalCloudError(error instanceof Error ? error : new Error(msg));
      return;
    }
    showToastRef.current('Cloud sync paused — changes saved locally');
  };

  const effectiveWorkspaceOwnerId = cloudUser ? activeWorkspaceOwnerId || cloudUser.uid : null;
  const isWorkspaceOwner = Boolean(
    !cloudUser || !effectiveWorkspaceOwnerId || effectiveWorkspaceOwnerId === cloudUser.uid
  );

  useEffect(() => {
    writeStorage(ACTIVE_WORKSPACE_KEY, activeWorkspaceOwnerId || '');
  }, [activeWorkspaceOwnerId]);

  useEffect(() => {
    return () => {
      if (cloudSyncTimerRef.current) clearTimeout(cloudSyncTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unsub: (() => void) | null = null;

    Promise.all([import('firebase/auth'), loadFirebase()])
      .then(([{ onAuthStateChanged }, { auth }]) => {
        if (cancelled) return;
        unsub = onAuthStateChanged(auth, (user) => {
          setCloudUser(user);
          setIsAuthReady(true);
        });
      })
      .catch(() => {
        if (!cancelled) setIsAuthReady(true);
      });

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, []);

  const syncUserUid = cloudUser?.uid ?? null;
  const syncUserEmail = cloudUser?.email ?? null;
  const syncUserVerified = Boolean(cloudUser?.emailVerified);

  useEffect(() => {
    if (!isAuthReady) return;
    if (!syncUserUid || !canSyncCloud) {
      cloudReadyRef.current = false;
      workspaceExistsRef.current = false;
      cloudTeamIdsRef.current = new Set();
      editorEmailsRef.current = [];
      lastWorkspaceSigRef.current = '';
      lastTeamSigsRef.current = new Map();
      lastPushedRawWorkspaceSigRef.current = '';
      lastPushedRawTeamSigsRef.current = new Map();
      if (cloudSyncTimerRef.current) {
        clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
      return;
    }
    if (!syncUserVerified) {
      showToastRef.current('Please sign in with a verified Google account');
      return;
    }

    const actorUid = syncUserUid;
    const actorEmailLower = normalizeEmail(syncUserEmail);
    const targetOwnerId = activeWorkspaceOwnerId || actorUid;
    const targetIsOwner = targetOwnerId === actorUid;
    if (targetIsOwner && !canBootstrapOwnWorkspace) {
      return;
    }

    let cancelled = false;
    let unsubCloud: (() => void) | null = null;

    cloudReadyRef.current = false;
    workspaceExistsRef.current = false;
    cloudTeamIdsRef.current = new Set();
    editorEmailsRef.current = [];
    lastWorkspaceSigRef.current = '';
    lastTeamSigsRef.current = new Map();
    lastPushedRawWorkspaceSigRef.current = '';
    lastPushedRawTeamSigsRef.current = new Map();
    setIsCloudBusy(true);

    (async () => {
      try {
        const { bootstrapCloudWorkspace, subscribeToCloudWorkspace } = await loadCloudSync();
        if (cancelled) return;
        const result = await bootstrapCloudWorkspace(
          targetOwnerId,
          actorUid,
          actorEmailLower,
          appStateRef.current
        );
        if (cancelled) return;

        if (result.mode === 'missing_shared') {
          if (canBootstrapOwnWorkspace) {
            setActiveWorkspaceOwnerId(actorUid);
            showToastRef.current('Shared workspace unavailable — switched to your teams');
          } else {
            setActiveWorkspaceOwnerId(null);
            showToastRef.current('Shared workspace unavailable');
          }
          return;
        }

        workspaceExistsRef.current = result.workspaceExists;
        cloudTeamIdsRef.current = result.cloudTeamIds;
        editorEmailsRef.current = result.editorEmails;

        let hasHydratedFromCloud = result.mode === 'uploaded';
        if (result.mode === 'uploaded') {
          lastWorkspaceSigRef.current = result.workspaceSig;
          lastTeamSigsRef.current = result.teamSigs;
          lastPushedRawWorkspaceSigRef.current = result.workspaceSig;
          lastPushedRawTeamSigsRef.current = new Map(result.teamSigs);
          if (computeStateSignature(result.sanitizedState) !== computeStateSignature(appStateRef.current)) {
            setAppState(result.sanitizedState);
          }
          cloudReadyRef.current = true;
          showToastRef.current('Cloud sync enabled — local data uploaded');
        }

        unsubCloud = subscribeToCloudWorkspace(targetOwnerId, actorUid, actorEmailLower, {
          onState: ({
            nextState,
            cloudTeamIds,
            editorEmails,
            workspaceSig,
            teamSigs,
            fromLocalPendingWrite
          }) => {
            if (cancelled) return;
            workspaceExistsRef.current = true;
            cloudTeamIdsRef.current = cloudTeamIds;
            editorEmailsRef.current = editorEmails;
            if (fromLocalPendingWrite) return;

            if (
              hasHydratedFromCloud &&
              (cloudSyncTimerRef.current !== null ||
                isPushingToCloudRef.current ||
                pendingPushAfterFlightRef.current ||
                hasUnsyncedLocalChanges(appStateRef.current, targetIsOwner, {
                  lastWorkspaceSig: lastWorkspaceSigRef.current,
                  lastPushedRawWorkspaceSig: lastPushedRawWorkspaceSigRef.current,
                  lastTeamSigs: lastTeamSigsRef.current,
                  lastPushedRawTeamSigs: lastPushedRawTeamSigsRef.current,
                  cloudTeamIds: cloudTeamIdsRef.current
                }))
            ) {
              return;
            }

            const currentLocal = appStateRef.current;
            const preservedActiveId =
              hasHydratedFromCloud && nextState.teams.some((t) => t.id === currentLocal.activeTeamId)
                ? currentLocal.activeTeamId
                : nextState.activeTeamId;
            const mergedIncoming: AppState = {
              ...nextState,
              activeTeamId: preservedActiveId
            };

            const nextFullSig = computeStateSignature(mergedIncoming);
            const localFullSig = computeStateSignature(currentLocal);

            const syncedWsSig = targetIsOwner
              ? computeWorkspaceMetaSignature(mergedIncoming, true)
              : workspaceSig;
            lastWorkspaceSigRef.current = syncedWsSig;
            lastTeamSigsRef.current = teamSigs;
            lastPushedRawWorkspaceSigRef.current = syncedWsSig;
            lastPushedRawTeamSigsRef.current = new Map(teamSigs);

            if (nextFullSig !== localFullSig) {
              clearAllScoreDrafts();
              setAppState(mergedIncoming);
              if (!hasHydratedFromCloud) {
                showToastRef.current(targetIsOwner ? 'Synced data from cloud' : 'Loaded shared teams');
              }
            }
            hasHydratedFromCloud = true;
            cloudReadyRef.current = true;
          },
          onAccessRevoked: () => {
            if (cancelled) return;
            if (canBootstrapOwnWorkspace) {
              setActiveWorkspaceOwnerId(actorUid);
              showToastRef.current('Shared access ended — switched to your teams');
            } else {
              setActiveWorkspaceOwnerId(null);
              showToastRef.current('Shared access ended');
            }
          },
          onError: (err) => {
            if (!cancelled) reportCloudError(err);
          }
        });
      } catch (err) {
        if (!cancelled) reportCloudError(err);
      } finally {
        if (!cancelled) setIsCloudBusy(false);
      }
    })();

    return () => {
      cancelled = true;
      cloudReadyRef.current = false;
      if (cloudSyncTimerRef.current) {
        clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
      if (unsubCloud) unsubCloud();
    };
  }, [
    isAuthReady,
    canSyncCloud,
    canBootstrapOwnWorkspace,
    syncUserUid,
    syncUserEmail,
    syncUserVerified,
    activeWorkspaceOwnerId,
    appStateRef,
    setAppState
  ]);

  useEffect(() => {
    if (!cloudUser || !cloudUser.emailVerified || !effectiveWorkspaceOwnerId || !cloudReadyRef.current || !canSyncCloud) {
      return;
    }

    if (
      !hasUnsyncedLocalChanges(appState, isWorkspaceOwner, {
        lastWorkspaceSig: lastWorkspaceSigRef.current,
        lastPushedRawWorkspaceSig: lastPushedRawWorkspaceSigRef.current,
        lastTeamSigs: lastTeamSigsRef.current,
        lastPushedRawTeamSigs: lastPushedRawTeamSigsRef.current,
        cloudTeamIds: cloudTeamIdsRef.current
      })
    ) {
      return;
    }

    if (cloudSyncTimerRef.current) {
      clearTimeout(cloudSyncTimerRef.current);
    }

    const delay = forceImmediatePushRef.current ? 0 : 1200;
    forceImmediatePushRef.current = false;
    const actorUid = cloudUser.uid;
    const targetOwnerId = effectiveWorkspaceOwnerId;
    const targetIsOwner = isWorkspaceOwner;

    const runPush = async () => {
      if (isPushingToCloudRef.current) {
        pendingPushAfterFlightRef.current = true;
        return;
      }
      isPushingToCloudRef.current = true;
      try {
        const { pushStateToCloud } = await loadCloudSync();
        do {
          pendingPushAfterFlightRef.current = false;
          const rawState = appStateRef.current;
          const rawWsSig = computeWorkspaceMetaSignature(rawState, targetIsOwner);
          const rawTeamSigs = computeAllTeamSignatures(rawState.teams, rawState.practiceSession);
          const pushed = await pushStateToCloud(rawState, {
            workspaceOwnerId: targetOwnerId,
            actorUid,
            isOwner: targetIsOwner,
            editorEmails: editorEmailsRef.current,
            knownWorkspaceExists: workspaceExistsRef.current,
            knownCloudTeamIds: cloudTeamIdsRef.current,
            lastSyncedWorkspaceSig: lastWorkspaceSigRef.current,
            lastSyncedTeamSigs: lastTeamSigsRef.current
          });
          workspaceExistsRef.current = pushed.workspaceExists;
          cloudTeamIdsRef.current = pushed.cloudTeamIds;
          lastWorkspaceSigRef.current = pushed.workspaceSig;
          lastTeamSigsRef.current = pushed.teamSigs;
          lastPushedRawWorkspaceSigRef.current = rawWsSig;
          lastPushedRawTeamSigsRef.current = rawTeamSigs;
        } while (pendingPushAfterFlightRef.current);
      } catch (err) {
        reportCloudError(err);
      } finally {
        isPushingToCloudRef.current = false;
      }
    };

    cloudSyncTimerRef.current = setTimeout(() => {
      cloudSyncTimerRef.current = null;
      void runPush();
    }, delay);
  }, [appState, appStateRef, canSyncCloud, cloudUser, effectiveWorkspaceOwnerId, isWorkspaceOwner]);

  const ensureWorkspaceExistsInCloud = async (forceAll = false) => {
    if (!cloudUser || !effectiveWorkspaceOwnerId || workspaceExistsRef.current) return;
    const { pushStateToCloud } = await loadCloudSync();
    const rawState = appStateRef.current;
    const rawWsSig = computeWorkspaceMetaSignature(rawState, isWorkspaceOwner);
    const rawTeamSigs = computeAllTeamSignatures(rawState.teams, rawState.practiceSession);
    const pushed = await pushStateToCloud(rawState, {
      workspaceOwnerId: effectiveWorkspaceOwnerId,
      actorUid: cloudUser.uid,
      isOwner: isWorkspaceOwner,
      editorEmails: editorEmailsRef.current,
      knownWorkspaceExists: workspaceExistsRef.current,
      knownCloudTeamIds: cloudTeamIdsRef.current,
      lastSyncedWorkspaceSig: lastWorkspaceSigRef.current,
      lastSyncedTeamSigs: lastTeamSigsRef.current,
      ...(forceAll ? { forceAll: true } : {})
    });
    workspaceExistsRef.current = pushed.workspaceExists;
    cloudTeamIdsRef.current = pushed.cloudTeamIds;
    lastWorkspaceSigRef.current = pushed.workspaceSig;
    lastTeamSigsRef.current = pushed.teamSigs;
    lastPushedRawWorkspaceSigRef.current = rawWsSig;
    lastPushedRawTeamSigsRef.current = rawTeamSigs;
  };

  const requestImmediateCloudPush = () => {
    forceImmediatePushRef.current = true;
  };

  const handleCloudSignIn = async () => {
    if (!isAuthReady || isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      const { signInWithGoogle } = await loadFirebase();
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked') {
        showToast('Sign-in popup blocked — allow popups and retry');
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        showToast('Add this domain in Firebase Auth → Authorized domains');
        return;
      }
      showToast('Could not sign in with Google');
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleCloudSignOut = async () => {
    if (isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      if (cloudUser?.uid) {
        const { unregisterFcmDeviceToken } = await loadPushMessaging();
        await unregisterFcmDeviceToken(cloudUser.uid).catch(() => undefined);
      }
      onSignedOutRef.current?.();
      const { signOutUser } = await loadFirebase();
      await signOutUser();
      setActiveWorkspaceOwnerId(null);
      showToast(canBootstrapOwnWorkspace ? 'Signed out — local copy kept on this device' : 'Signed out');
    } catch {
      showToast('Could not sign out');
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handlePushLocalToCloud = async () => {
    if (!cloudUser || !cloudUser.emailVerified || !effectiveWorkspaceOwnerId) {
      return showToast('Sign in with Google first');
    }
    if (isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      const { pushStateToCloud } = await loadCloudSync();
      const pushed = await pushStateToCloud(appStateRef.current, {
        workspaceOwnerId: effectiveWorkspaceOwnerId,
        actorUid: cloudUser.uid,
        isOwner: isWorkspaceOwner,
        editorEmails: editorEmailsRef.current,
        knownWorkspaceExists: workspaceExistsRef.current,
        knownCloudTeamIds: cloudTeamIdsRef.current,
        lastSyncedWorkspaceSig: lastWorkspaceSigRef.current,
        lastSyncedTeamSigs: lastTeamSigsRef.current,
        forceAll: true
      });
      workspaceExistsRef.current = pushed.workspaceExists;
      cloudTeamIdsRef.current = pushed.cloudTeamIds;
      lastWorkspaceSigRef.current = pushed.workspaceSig;
      lastTeamSigsRef.current = pushed.teamSigs;
      showToast('Synced to cloud');
    } catch (err) {
      reportCloudError(err);
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleSwitchWorkspace = (ownerId: string) => {
    if (!cloudUser || isCloudBusy) return;
    if (ownerId === effectiveWorkspaceOwnerId) return;
    setActiveWorkspaceOwnerId(ownerId);
    onWorkspaceSwitched();
  };

  return {
    cloudUser,
    isAuthReady,
    isCloudBusy,
    setIsCloudBusy,
    fatalCloudError,
    activeWorkspaceOwnerId,
    setActiveWorkspaceOwnerId,
    effectiveWorkspaceOwnerId,
    isWorkspaceOwner,
    editorEmailsRef,
    reportCloudError,
    ensureWorkspaceExistsInCloud,
    requestImmediateCloudPush,
    handleCloudSignIn,
    handleCloudSignOut,
    handlePushLocalToCloud,
    handleSwitchWorkspace
  };
}
