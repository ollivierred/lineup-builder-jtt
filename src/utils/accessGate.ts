import type { CoCoachInviteModalMode } from '../components/CoCoachInviteModal';
import type { AppAccessMode } from '../types';
import type { CoachInviteRecord } from './cloudSync';

export type AccessGateDecision =
  | { kind: 'allow' }
  | { kind: 'loading'; subtitle: string }
  | { kind: 'private_signin' }
  | { kind: 'invite_required' }
  | {
      kind: 'invite_flow';
      mode: CoCoachInviteModalMode;
      invite: CoachInviteRecord | null;
    };

export interface ResolveAccessGateParams {
  accessMode: AppAccessMode;
  isAccessModeLoaded: boolean;
  isAuthReady: boolean;
  isSignedInVerified: boolean;
  isAppOwner: boolean;
  hasLoadedInvites: boolean;
  hasPendingInviteLink: boolean;
  hasOfflineApprovedAccess: boolean;
  incomingInvites: CoachInviteRecord[];
  coCoachInviteModalState: {
    mode: CoCoachInviteModalMode;
    invite: CoachInviteRecord | null;
  } | null;
}

export function resolveAccessGate({
  accessMode,
  isAccessModeLoaded,
  isAuthReady,
  isSignedInVerified,
  isAppOwner,
  hasLoadedInvites,
  hasPendingInviteLink,
  hasOfflineApprovedAccess,
  incomingInvites,
  coCoachInviteModalState
}: ResolveAccessGateParams): AccessGateDecision {
  // 1. Clean full-screen Co-Coach Invite Gate applies in BOTH Private and Open modes
  if (hasPendingInviteLink) {
    if (!isAuthReady) {
      return { kind: 'loading', subtitle: 'Opening co-coach invite...' };
    }
    if (!isSignedInVerified) {
      return { kind: 'invite_flow', mode: 'signin', invite: null };
    }
    if (!hasLoadedInvites) {
      return { kind: 'loading', subtitle: 'Checking your invite...' };
    }
    if (coCoachInviteModalState) {
      return {
        kind: 'invite_flow',
        mode: coCoachInviteModalState.mode,
        invite: coCoachInviteModalState.invite
      };
    }
    if (isAppOwner) {
      return { kind: 'allow' };
    }
    return { kind: 'loading', subtitle: 'Opening shared teams...' };
  }

  // 2. Bootstrapped Head Coach always has immediate access (including offline)
  if (isAppOwner) {
    return { kind: 'allow' };
  }

  // 3. Wait for auth & live access mode before deciding entry
  if (!isAuthReady) {
    return { kind: 'loading', subtitle: 'Loading...' };
  }
  if (!isAccessModeLoaded) {
    return { kind: 'loading', subtitle: 'Checking club access...' };
  }

  // 4. Open Coach Mode allows visitors to use their own separate workspace
  if (accessMode === 'open') {
    return { kind: 'allow' };
  }

  // 5. Private Club Mode (default)
  if (!isSignedInVerified) {
    return { kind: 'private_signin' };
  }

  if (!hasLoadedInvites) {
    if (hasOfflineApprovedAccess) {
      return { kind: 'allow' };
    }
    return { kind: 'loading', subtitle: 'Checking club access...' };
  }

  const acceptedInvite = incomingInvites.find((inv) => inv.status === 'accepted');
  if (acceptedInvite) {
    return { kind: 'allow' };
  }

  const pendingEmailInvite = incomingInvites.find(
    (inv) => inv.status === 'pending' && inv.inviteMode !== 'link'
  );
  if (pendingEmailInvite) {
    return { kind: 'invite_flow', mode: 'confirm', invite: pendingEmailInvite };
  }

  const requestedInvite = incomingInvites.find((inv) => inv.status === 'requested');
  if (requestedInvite) {
    return { kind: 'invite_flow', mode: 'waiting_approval', invite: requestedInvite };
  }

  return { kind: 'invite_required' };
}

export interface ResolveCloudSyncAuthParams {
  accessMode: AppAccessMode;
  isAccessModeLoaded: boolean;
  isSignedInVerified: boolean;
  isAppOwner: boolean;
  hasPendingInviteLink: boolean;
  hasLoadedInvites: boolean;
  hasOfflineApprovedAccess: boolean;
  actorUid: string | null;
  targetOwnerId: string | null;
  incomingInvites: CoachInviteRecord[];
}

export function resolveCloudSyncAuthorization({
  accessMode,
  isAccessModeLoaded,
  isSignedInVerified,
  isAppOwner,
  hasPendingInviteLink,
  hasLoadedInvites,
  hasOfflineApprovedAccess,
  actorUid,
  targetOwnerId,
  incomingInvites
}: ResolveCloudSyncAuthParams): {
  canSyncCloud: boolean;
  canBootstrapOwnWorkspace: boolean;
} {
  if (!isSignedInVerified || !actorUid || !targetOwnerId) {
    return { canSyncCloud: false, canBootstrapOwnWorkspace: false };
  }

  // Never create a personal workspace or sync while a co-coach invite link is being resolved
  if (hasPendingInviteLink) {
    return { canSyncCloud: false, canBootstrapOwnWorkspace: false };
  }

  if (isAppOwner) {
    return { canSyncCloud: true, canBootstrapOwnWorkspace: true };
  }

  if (!isAccessModeLoaded) {
    return { canSyncCloud: false, canBootstrapOwnWorkspace: false };
  }

  // Connecting to own personal workspace is only allowed in Open Coach Mode
  if (targetOwnerId === actorUid) {
    const allowed = accessMode === 'open';
    return { canSyncCloud: allowed, canBootstrapOwnWorkspace: allowed };
  }

  // Connecting to a shared workspace requires an approved/active incoming invite (or cached offline approval)
  if (hasLoadedInvites) {
    const approved = incomingInvites.some(
      (inv) =>
        inv.workspaceOwnerId === targetOwnerId &&
        (inv.status === 'accepted' || (inv.status === 'pending' && inv.inviteMode !== 'link'))
    );
    return { canSyncCloud: approved, canBootstrapOwnWorkspace: false };
  }

  return { canSyncCloud: hasOfflineApprovedAccess, canBootstrapOwnWorkspace: false };
}
