import type { User } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { CoCoachInviteModalMode } from '../components/CoCoachInviteModal';
import type { SettingsTab } from '../types';
import type { CoachInviteRecord } from '../utils/cloudSync';
import { buildCoachInviteUrl, extractCoachInviteIdFromUrl } from '../utils/rsvpSync';
import { normalizeEmail } from '../utils/syncSignatures';
import { buildSmsHref, formatPhoneInput } from '../utils/teamHelpers';
import { loadCloudSync, loadFirebase, loadPushMessaging, type ToastAction } from './useCloudSync';

const INVITE_PHONES_KEY = 'jtt_invite_phones_v1';

const readInvitePhones = (): Record<string, string> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(INVITE_PHONES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
};

const writeInvitePhones = (map: Record<string, string>) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INVITE_PHONES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage restrictions
  }
};

interface UseCoachInvitesParams {
  cloudUser: User | null;
  isAuthReady: boolean;
  isCloudBusy: boolean;
  setIsCloudBusy: Dispatch<SetStateAction<boolean>>;
  isWorkspaceOwner: boolean;
  canUseOwnWorkspace?: boolean;
  isViewOnlyMode: boolean;
  isSettingsOpen: boolean;
  setIsSettingsOpen: Dispatch<SetStateAction<boolean>>;
  setSettingsTab: Dispatch<SetStateAction<SettingsTab>>;
  activeWorkspaceOwnerId: string | null;
  effectiveWorkspaceOwnerId: string | null;
  setActiveWorkspaceOwnerId: Dispatch<SetStateAction<string | null>>;
  editorEmailsRef: MutableRefObject<string[]>;
  ensureWorkspaceExistsInCloud: (forceAll?: boolean) => Promise<void>;
  reportCloudError: (error: unknown) => void;
  showToast: (msg: string, action?: ToastAction) => void;
  onResetBackgroundPush?: () => void;
}

export function useCoachInvites({
  cloudUser,
  isAuthReady,
  isCloudBusy,
  setIsCloudBusy,
  isWorkspaceOwner,
  canUseOwnWorkspace = true,
  isViewOnlyMode,
  isSettingsOpen,
  setIsSettingsOpen,
  setSettingsTab,
  activeWorkspaceOwnerId,
  effectiveWorkspaceOwnerId,
  setActiveWorkspaceOwnerId,
  editorEmailsRef,
  ensureWorkspaceExistsInCloud,
  reportCloudError,
  showToast,
  onResetBackgroundPush
}: UseCoachInvitesParams) {
  const [outgoingInvites, setOutgoingInvites] = useState<CoachInviteRecord[]>([]);
  const [incomingInvites, setIncomingInvites] = useState<CoachInviteRecord[]>([]);
  const [hasLoadedInvites, setHasLoadedInvites] = useState(false);
  const [pendingInviteLinkId, setPendingInviteLinkId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const fromUrl = extractCoachInviteIdFromUrl(window.location.href);
    if (fromUrl) {
      try {
        window.sessionStorage.setItem('jtt_pending_coach_invite_v1', fromUrl);
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('coachInvite');
        window.history.replaceState({}, '', cleanUrl.toString());
      } catch {
        // Ignore storage/history restrictions
      }
      return fromUrl;
    }
    try {
      return window.sessionStorage.getItem('jtt_pending_coach_invite_v1') || null;
    } catch {
      return null;
    }
  });
  const [dismissedInviteModal, setDismissedInviteModal] = useState(false);
  const [fetchedLinkInvite, setFetchedLinkInvite] = useState<{
    inviteId: string;
    invite: CoachInviteRecord | null;
  } | null>(null);
  const [newCoachName, setNewCoachName] = useState('');
  const [newCoachPhone, setNewCoachPhone] = useState('');
  const [invitePhonesMap, setInvitePhonesMap] = useState<Record<string, string>>(() => readInvitePhones());

  const prevOutgoingStatusesRef = useRef<Map<string, string>>(new Map());
  const outgoingInitializedRef = useRef(false);
  const prevIncomingStatusesRef = useRef<Map<string, string>>(new Map());
  const incomingInitializedRef = useRef(false);

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const reportCloudErrorRef = useRef(reportCloudError);
  reportCloudErrorRef.current = reportCloudError;

  const activeIncomingInvites = incomingInvites.filter((inv) => inv.status !== 'declined');
  const pendingIncomingInvites = activeIncomingInvites.filter((inv) => inv.status === 'pending');
  const requestedOutgoingInvites = outgoingInvites.filter((inv) => inv.status === 'requested');

  const activeSharedInvite =
    !isWorkspaceOwner && effectiveWorkspaceOwnerId
      ? activeIncomingInvites.find((inv) => inv.workspaceOwnerId === effectiveWorkspaceOwnerId) || null
      : null;

  const clearPendingInviteLink = () => {
    setPendingInviteLinkId(null);
    setFetchedLinkInvite(null);
    try {
      window.sessionStorage.removeItem('jtt_pending_coach_invite_v1');
    } catch {
      // Ignore storage errors
    }
  };

  // Look up unclaimed phone-first single-use invite token once signed in
  useEffect(() => {
    if (!pendingInviteLinkId || !cloudUser?.emailVerified || !hasLoadedInvites) return;
    if (incomingInvites.some((inv) => inv.id === pendingInviteLinkId)) return;
    if (outgoingInvites.some((inv) => inv.id === pendingInviteLinkId)) return;
    if (fetchedLinkInvite?.inviteId === pendingInviteLinkId) return;

    let cancelled = false;
    loadCloudSync()
      .then(({ fetchCoachInviteById }) => fetchCoachInviteById(pendingInviteLinkId))
      .then((record) => {
        if (!cancelled) {
          setFetchedLinkInvite({ inviteId: pendingInviteLinkId, invite: record });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFetchedLinkInvite({ inviteId: pendingInviteLinkId, invite: null });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    pendingInviteLinkId,
    cloudUser?.emailVerified,
    hasLoadedInvites,
    incomingInvites,
    outgoingInvites,
    fetchedLinkInvite
  ]);

  const coCoachInviteModalState:
    | { mode: CoCoachInviteModalMode; invite: CoachInviteRecord | null }
    | null = (() => {
    if (dismissedInviteModal) return null;
    if (pendingInviteLinkId) {
      if (!isAuthReady) return null;
      if (!cloudUser || !cloudUser.emailVerified) {
        return { mode: 'signin', invite: null };
      }
      if (!hasLoadedInvites) return null;
      const matched = incomingInvites.find((inv) => inv.id === pendingInviteLinkId);
      if (matched) {
        if (matched.status === 'pending') return { mode: 'confirm', invite: matched };
        if (matched.status === 'requested') return { mode: 'waiting_approval', invite: matched };
        return null;
      }
      if (outgoingInvites.some((inv) => inv.id === pendingInviteLinkId)) {
        return null;
      }
      if (fetchedLinkInvite?.inviteId !== pendingInviteLinkId) {
        return null;
      }
      if (
        fetchedLinkInvite.invite &&
        fetchedLinkInvite.invite.inviteMode === 'link' &&
        fetchedLinkInvite.invite.status === 'pending' &&
        fetchedLinkInvite.invite.workspaceOwnerId !== cloudUser.uid
      ) {
        return { mode: 'claim', invite: fetchedLinkInvite.invite };
      }
      if (pendingInviteLinkId.startsWith('cinv_')) {
        return { mode: 'invalid_link', invite: null };
      }
      return { mode: 'wrong_account', invite: null };
    }
    if (
      cloudUser?.emailVerified &&
      hasLoadedInvites &&
      pendingIncomingInvites.length > 0 &&
      !isSettingsOpen
    ) {
      return { mode: 'confirm', invite: pendingIncomingInvites[0] };
    }
    return null;
  })();

  // If the deep-linked invite was already accepted (or belongs to the owner), jump straight in & clear the pending link
  useEffect(() => {
    if (!pendingInviteLinkId || !cloudUser?.emailVerified || !hasLoadedInvites) return;
    const matched = incomingInvites.find((inv) => inv.id === pendingInviteLinkId);
    if (matched && matched.status === 'accepted') {
      clearPendingInviteLink();
      setActiveWorkspaceOwnerId(matched.workspaceOwnerId);
      showToastRef.current(`Opened ${matched.ownerName}'s shared teams`);
      return;
    }
    if (outgoingInvites.some((inv) => inv.id === pendingInviteLinkId)) {
      clearPendingInviteLink();
    }
  }, [
    pendingInviteLinkId,
    cloudUser?.emailVerified,
    hasLoadedInvites,
    incomingInvites,
    outgoingInvites,
    setActiveWorkspaceOwnerId
  ]);

  // Live subscription to outgoing and incoming co-coach invites
  useEffect(() => {
    if (!isAuthReady || !cloudUser || !cloudUser.emailVerified) {
      setOutgoingInvites([]);
      setIncomingInvites([]);
      setHasLoadedInvites(false);
      prevOutgoingStatusesRef.current = new Map();
      outgoingInitializedRef.current = false;
      prevIncomingStatusesRef.current = new Map();
      incomingInitializedRef.current = false;
      return;
    }

    const emailLower = normalizeEmail(cloudUser.email);
    if (!emailLower) return;

    let cancelled = false;
    let unsubInvites: (() => void) | null = null;
    let incomingSeen = false;
    let outgoingSeen = false;

    loadCloudSync()
      .then(({ subscribeToCoachInvites }) => {
        if (cancelled) return;
        unsubInvites = subscribeToCoachInvites(cloudUser.uid, emailLower, {
          onOutgoing: (invites) => {
            if (outgoingInitializedRef.current) {
              for (const inv of invites) {
                const prevStatus = prevOutgoingStatusesRef.current.get(inv.id);
                if (prevStatus !== 'requested' && inv.status === 'requested') {
                  showToastRef.current(
                    `${inv.coachName || inv.inviteeName || inv.coachEmail} requested co-coach access`,
                    {
                      label: 'Review',
                      onClick: () => {
                        setSettingsTab('sync');
                        setIsSettingsOpen(true);
                      }
                    }
                  );
                } else if (
                  prevStatus &&
                  prevStatus !== 'accepted' &&
                  prevStatus !== 'requested' &&
                  inv.status === 'accepted'
                ) {
                  showToastRef.current(`${inv.coachName || inv.coachEmail} confirmed your co-coach invite!`);
                }
              }
            }
            const nextMap = new Map<string, string>();
            invites.forEach((inv) => nextMap.set(inv.id, inv.status));
            prevOutgoingStatusesRef.current = nextMap;
            outgoingInitializedRef.current = true;
            setOutgoingInvites(invites);
            outgoingSeen = true;
            if (incomingSeen) setHasLoadedInvites(true);
          },
          onIncoming: (invites) => {
            if (incomingInitializedRef.current) {
              for (const inv of invites) {
                const prevStatus = prevIncomingStatusesRef.current.get(inv.id);
                if (prevStatus === 'requested' && inv.status === 'accepted') {
                  clearPendingInviteLink();
                  setDismissedInviteModal(false);
                  setActiveWorkspaceOwnerId(inv.workspaceOwnerId);
                  showToastRef.current(`${inv.ownerName} approved your co-coach access!`);
                }
              }
            }
            const nextInMap = new Map<string, string>();
            invites.forEach((inv) => nextInMap.set(inv.id, inv.status));
            prevIncomingStatusesRef.current = nextInMap;
            incomingInitializedRef.current = true;

            setIncomingInvites(invites);
            incomingSeen = true;
            if (outgoingSeen) setHasLoadedInvites(true);

            const activeSharedInvites = invites.filter(
              (inv) =>
                inv.status === 'accepted' ||
                (inv.status === 'pending' && inv.inviteMode !== 'link')
            );
            const acceptedSharedInvite = invites.find((inv) => inv.status === 'accepted');

            // In Private Club Mode (non-owner), automatically land an approved co-coach in their shared club workspace
            if (
              !canUseOwnWorkspace &&
              acceptedSharedInvite &&
              (!activeWorkspaceOwnerId || activeWorkspaceOwnerId === cloudUser.uid)
            ) {
              setActiveWorkspaceOwnerId(acceptedSharedInvite.workspaceOwnerId);
              return;
            }

            if (
              activeWorkspaceOwnerId &&
              activeWorkspaceOwnerId !== cloudUser.uid &&
              !activeSharedInvites.some((inv) => inv.workspaceOwnerId === activeWorkspaceOwnerId)
            ) {
              if (canUseOwnWorkspace) {
                setActiveWorkspaceOwnerId(cloudUser.uid);
                showToastRef.current('Shared access ended — switched to your teams');
              } else {
                setActiveWorkspaceOwnerId(null);
                showToastRef.current('Shared access ended');
              }
              return;
            }
          },
          onError: (err) => {
            reportCloudErrorRef.current(err);
          }
        });
      })
      .catch((err) => {
        if (!cancelled) reportCloudErrorRef.current(err);
      });

    return () => {
      cancelled = true;
      if (unsubInvites) unsubInvites();
    };
  }, [
    isAuthReady,
    canUseOwnWorkspace,
    cloudUser?.uid,
    cloudUser?.email,
    cloudUser?.emailVerified,
    activeWorkspaceOwnerId,
    setActiveWorkspaceOwnerId,
    setIsSettingsOpen,
    setSettingsTab
  ]);

  const handleTextCoCoachInvite = (invite: CoachInviteRecord, explicitPhone?: string) => {
    const inviteUrl = buildCoachInviteUrl(invite.id);
    const ownerLabel = cloudUser?.displayName?.trim() || invite.ownerName || 'Your head coach';
    const greeting = invite.inviteeName ? `Hi ${invite.inviteeName} — ` : '';
    const body = `${greeting}${ownerLabel} invited you to co-manage JTT lineups. Tap the link to sign in with Google and request access:\n${inviteUrl}`;
    const phone = (explicitPhone ?? invitePhonesMap[invite.id] ?? '').trim();
    window.location.href = buildSmsHref(phone ? [phone] : [], body);
  };

  const handleShareCoCoachInvite = async (invite: CoachInviteRecord) => {
    const inviteUrl = buildCoachInviteUrl(invite.id);
    const ownerLabel = cloudUser?.displayName?.trim() || invite.ownerName || 'Your head coach';
    const isLink = invite.inviteMode === 'link';
    const inviteText = isLink
      ? `${invite.inviteeName ? `Hi ${invite.inviteeName} — ` : ''}${ownerLabel} invited you to co-manage JTT lineups. Tap the link to sign in with Google and request access:`
      : `${ownerLabel} invited you (${invite.coachEmail}) to co-manage JTT lineups. Tap the link to sign in with Google and confirm:`;
    const copyPayload = inviteUrl ? `${inviteText}\n${inviteUrl}` : inviteText;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && inviteUrl) {
      try {
        await navigator.share({
          title: 'JTT Lineup Builder Co-Coach Invite',
          text: inviteText,
          url: inviteUrl
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(copyPayload);
        showToast('Invite link copied — ready to send');
        return;
      }
    } catch {
      // Fall through to legacy copy
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = copyPayload;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      showToast('Invite link copied — ready to send');
    } catch {
      showToast('Could not copy link — copy the page URL from your browser');
    }
  };

  const handleCreateTextCoCoachInvite = async () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (!cloudUser || !cloudUser.emailVerified || !isWorkspaceOwner) return;
    if (isCloudBusy) return;

    const cleanName = newCoachName.trim();
    if (!cleanName) return showToast("Enter your co-coach's name");

    const ownerEmailLower = normalizeEmail(cloudUser.email);
    const formattedPhone = formatPhoneInput(newCoachPhone);
    setIsCloudBusy(true);
    try {
      await ensureWorkspaceExistsInCloud(true);
      const { createLinkCoCoachInvite } = await loadCloudSync();
      const invite = await createLinkCoCoachInvite({
        ownerUid: cloudUser.uid,
        ownerName: cloudUser.displayName || ownerEmailLower,
        inviteeName: cleanName,
        currentEditorEmails: editorEmailsRef.current
      });

      if (formattedPhone) {
        setInvitePhonesMap((prev) => {
          const next = { ...prev, [invite.id]: formattedPhone };
          writeInvitePhones(next);
          return next;
        });
      }

      setNewCoachName('');
      setNewCoachPhone('');
      handleTextCoCoachInvite(invite, formattedPhone);
      showToast('Invite created — tap Approve once they request access', {
        label: 'Share Link',
        onClick: () => {
          void handleShareCoCoachInvite(invite);
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create co-coach invite';
      if (
        msg.includes('Quota exceeded') ||
        msg.includes('Missing or insufficient permissions') ||
        msg.includes('permission-denied')
      ) {
        reportCloudError(err);
      } else {
        showToast(msg);
      }
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleClaimCoachInviteLink = async (invite: CoachInviteRecord) => {
    if (!cloudUser || !cloudUser.emailVerified || isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      const { claimCoachInviteLink } = await loadCloudSync();
      await claimCoachInviteLink({
        inviteId: invite.id,
        coachUid: cloudUser.uid,
        coachEmailLower: normalizeEmail(cloudUser.email),
        coachName: cloudUser.displayName || cloudUser.email || ''
      });
      showToast(`Request sent to ${invite.ownerName}`);
    } catch (err) {
      reportCloudError(err);
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleApproveCoCoachRequest = async (invite: CoachInviteRecord) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (!cloudUser || !cloudUser.emailVerified || !isWorkspaceOwner) return;
    if (isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      const { approveCoCoachRequest } = await loadCloudSync();
      const nextEditors = await approveCoCoachRequest({
        ownerUid: cloudUser.uid,
        inviteId: invite.id,
        coachEmailLower: invite.coachEmail,
        currentEditorEmails: editorEmailsRef.current
      });
      editorEmailsRef.current = nextEditors;
      showToast(`Approved ${invite.coachName || invite.inviteeName || invite.coachEmail}!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not approve co-coach';
      if (
        msg.includes('Quota exceeded') ||
        msg.includes('Missing or insufficient permissions') ||
        msg.includes('permission-denied')
      ) {
        reportCloudError(err);
      } else {
        showToast(msg);
      }
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleDeclineCoCoachRequest = async (invite: CoachInviteRecord) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (!cloudUser || !cloudUser.emailVerified || !isWorkspaceOwner) return;
    if (isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      const { declineCoCoachRequest } = await loadCloudSync();
      await declineCoCoachRequest({ inviteId: invite.id });
      showToast(`Declined request from ${invite.coachName || invite.inviteeName || invite.coachEmail}`);
    } catch (err) {
      reportCloudError(err);
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleResendCoCoachInvite = async (invite: CoachInviteRecord) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (!cloudUser || !cloudUser.emailVerified || !isWorkspaceOwner) return;
    if (isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      const { resendCoCoachInvite } = await loadCloudSync();
      const nextEditors = await resendCoCoachInvite({
        ownerUid: cloudUser.uid,
        ownerName: cloudUser.displayName || normalizeEmail(cloudUser.email) || 'Coach',
        inviteId: invite.id,
        coachEmailLower: invite.coachEmail,
        currentEditorEmails: editorEmailsRef.current
      });
      editorEmailsRef.current = nextEditors;
      showToast('Invite reset to Pending — share the link', {
        label: 'Share Link',
        onClick: () => {
          void handleShareCoCoachInvite({ ...invite, status: 'pending' });
        }
      });
    } catch (err) {
      reportCloudError(err);
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleAcceptCoachInvite = async (invite: CoachInviteRecord) => {
    if (!cloudUser || !cloudUser.emailVerified || isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      const { respondToCoachInvite } = await loadCloudSync();
      await respondToCoachInvite({
        inviteId: invite.id,
        decision: 'accepted',
        coachUid: cloudUser.uid,
        coachName: cloudUser.displayName || cloudUser.email || ''
      });
      clearPendingInviteLink();
      setDismissedInviteModal(false);
      setActiveWorkspaceOwnerId(invite.workspaceOwnerId);
      setIsSettingsOpen(false);
      showToast(`Confirmed — joined ${invite.ownerName}'s teams`);
    } catch (err) {
      reportCloudError(err);
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleDeclineCoachInvite = async (invite: CoachInviteRecord) => {
    if (!cloudUser || !cloudUser.emailVerified || isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      const { respondToCoachInvite } = await loadCloudSync();
      await respondToCoachInvite({
        inviteId: invite.id,
        decision: 'declined',
        coachUid: cloudUser.uid,
        coachName: cloudUser.displayName || cloudUser.email || ''
      });
      clearPendingInviteLink();
      if (effectiveWorkspaceOwnerId === invite.workspaceOwnerId) {
        setActiveWorkspaceOwnerId(canUseOwnWorkspace ? cloudUser.uid : null);
      }
      showToast(
        invite.status === 'requested'
          ? `Canceled access request to ${invite.ownerName}`
          : `Declined invite from ${invite.ownerName}`
      );
    } catch (err) {
      reportCloudError(err);
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleSwitchAccountForInvite = async () => {
    if (isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      if (cloudUser?.uid) {
        const { unregisterFcmDeviceToken } = await loadPushMessaging();
        await unregisterFcmDeviceToken(cloudUser.uid).catch(() => undefined);
      }
      onResetBackgroundPush?.();
      const { signOutUser, signInWithGoogle } = await loadFirebase();
      await signOutUser();
      setActiveWorkspaceOwnerId(null);
      setHasLoadedInvites(false);
      setFetchedLinkInvite(null);
      setDismissedInviteModal(false);
      const result = await signInWithGoogle();
      showToast(`Signed in as ${result.user.displayName || result.user.email || 'Coach'}`);
    } catch (err) {
      const code =
        typeof err === 'object' && err && 'code' in err ? String((err as { code?: string }).code) : '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        showToast('Could not switch Google account');
      }
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleRemoveCoCoach = async (invite: CoachInviteRecord) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (!cloudUser || !cloudUser.emailVerified || !isWorkspaceOwner) return;
    if (isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      const { removeCoCoach } = await loadCloudSync();
      const nextEditors = await removeCoCoach({
        ownerUid: cloudUser.uid,
        inviteId: invite.id,
        coachEmailLower: invite.coachEmail,
        currentEditorEmails: editorEmailsRef.current
      });
      editorEmailsRef.current = nextEditors;
      setInvitePhonesMap((prev) => {
        if (!(invite.id in prev)) return prev;
        const next = { ...prev };
        delete next[invite.id];
        writeInvitePhones(next);
        return next;
      });
      showToast(`Removed ${invite.coachName || invite.inviteeName || invite.coachEmail || 'invite'}`);
    } catch (err) {
      reportCloudError(err);
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handleLeaveSharedWorkspace = async (invite: CoachInviteRecord) => {
    if (!cloudUser || isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      const { leaveSharedWorkspaceInvite } = await loadCloudSync();
      await leaveSharedWorkspaceInvite({
        inviteId: invite.id,
        coachUid: cloudUser.uid,
        coachName: cloudUser.displayName || cloudUser.email || ''
      });
      if (effectiveWorkspaceOwnerId === invite.workspaceOwnerId) {
        setActiveWorkspaceOwnerId(canUseOwnWorkspace ? cloudUser.uid : null);
      }
      showToast(`Left ${invite.ownerName}'s shared teams`);
    } catch (err) {
      reportCloudError(err);
    } finally {
      setIsCloudBusy(false);
    }
  };

  return {
    outgoingInvites,
    incomingInvites,
    hasLoadedInvites,
    pendingInviteLinkId,
    pendingIncomingInvites,
    requestedOutgoingInvites,
    activeSharedInvite,
    coCoachInviteModalState,
    setDismissedInviteModal,
    newCoachName,
    setNewCoachName,
    newCoachPhone,
    setNewCoachPhone,
    invitePhonesMap,
    clearPendingInviteLink,
    handleTextCoCoachInvite,
    handleCreateTextCoCoachInvite,
    handleShareCoCoachInvite,
    handleClaimCoachInviteLink,
    handleApproveCoCoachRequest,
    handleDeclineCoCoachRequest,
    handleResendCoCoachInvite,
    handleAcceptCoachInvite,
    handleDeclineCoachInvite,
    handleSwitchAccountForInvite,
    handleRemoveCoCoach,
    handleLeaveSharedWorkspace
  };
}
