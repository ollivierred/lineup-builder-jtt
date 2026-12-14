import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, TouchEvent } from 'react';
import { AccessGateScreen } from './components/AccessGateScreen';
import { BottomDock } from './components/BottomDock';
import { DesktopSidebar } from './components/DesktopSidebar';
import { HomeTab } from './components/HomeTab';
import { Bell, Settings, TennisBall, X } from './components/Icons';
import { MobileLandscapeRail } from './components/MobileLandscapeRail';
import type { WrapUpWeekOptions } from './components/Modals';
import { OfflineIndicator } from './components/PWAControls';
import { TeamSwitcherBar } from './components/TeamSwitcherBar';

const CheckInTab = lazy(() =>
  import('./components/CheckInTab').then((m) => ({ default: m.CheckInTab }))
);
const LineupTab = lazy(() =>
  import('./components/LineupTab').then((m) => ({ default: m.LineupTab }))
);
const ExportTab = lazy(() =>
  import('./components/ExportTab').then((m) => ({ default: m.ExportTab }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const NotificationsModal = lazy(() =>
  import('./components/NotificationsModal').then((m) => ({ default: m.NotificationsModal }))
);
const JttGuideModal = lazy(() =>
  import('./components/JttGuide').then((m) => ({ default: m.JttGuideModal }))
);
const ParentRsvpPage = lazy(() =>
  import('./components/ParentRsvpPage').then((m) => ({ default: m.ParentRsvpPage }))
);
const ResetWeekModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.ResetWeekModal }))
);
const SlotPickerModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.SlotPickerModal }))
);
const ScorecardCourtDrawer = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.ScorecardCourtDrawer }))
);
const CoCoachInviteModal = lazy(() =>
  import('./components/CoCoachInviteModal').then((m) => ({ default: m.CoCoachInviteModal }))
);
const MatchDayInfoSheet = lazy(() =>
  import('./components/MatchDayInfoSheet').then((m) => ({ default: m.MatchDayInfoSheet }))
);
import {
  APPROVED_COACH_UIDS_KEY,
  DARK_MODE_KEY,
  DETAILS_LOCK_KEY,
  MATCH_DAY_MODE_KEY,
  STORAGE_KEY,
  THEME
} from './constants';
import { useAppAccessMode } from './hooks/useAppAccessMode';
import { useAppNotifications } from './hooks/useAppNotifications';
import { useCloudSync, type ToastAction } from './hooks/useCloudSync';
import { useCoachInvites } from './hooks/useCoachInvites';
import { useLineupMatchActions } from './hooks/useLineupMatchActions';
import { useRsvpPolls } from './hooks/useRsvpPolls';
import { useWorkspaceAdminActions } from './hooks/useWorkspaceAdminActions';
import type {
  AppState,
  CheckInSubTab,
  CheckInTextMode,
  Court,
  ExportMessageMode,
  ExportSubTab,
  HomeNudge,
  MatchHistoryEntry,
  SettingsTab,
  SlotRef,
  StepId,
  Team,
  TemplateKey
} from './types';
import { resolveAccessGate, resolveCloudSyncAuthorization } from './utils/accessGate';
import { canAccessSettingsTab } from './utils/coachPermissions';
import {
  hasMatchTimePassed,
  readNotificationPrefs,
  type NotificationPrefs
} from './utils/notifications';
import {
  buildRsvpPollPlayers,
  buildRsvpUrl,
  setRsvpPollOpenState
} from './utils/rsvpSync';
import { applyScheduledMatchToInfo } from './utils/scheduleHelpers';
import {
  applyCourtScoreDrafts,
  clearTeamScoreDrafts,
  createDefaultCourts,
  normalizeState,
  readStorage,
  saveCourtScoreDraft,
  writeStorage
} from './utils/storage';
import {
  applyTemplateTags,
  attachRsvpLinkToMessage,
  buildCoachTextMessage,
  buildMatchHistoryEntry,
  computePlayerStats,
  computeScorecardTotals,
  computeSeasonRecord,
  getAvailabilityCounts,
  getUnassignedAvailablePlayers
} from './utils/teamHelpers';
import { getUiStyles } from './utils/uiHelpers';

interface HeaderSwipeState {
  x: number;
  y: number;
  lastDx: number;
  locked: 'x' | 'y' | null;
}

function readApprovedCoachUids(): string[] {
  const raw = readStorage<unknown>(APPROVED_COACH_UIDS_KEY, null, true);
  return Array.isArray(raw)
    ? raw.filter((v): v is string => typeof v === 'string' && v.length > 0)
    : [];
}

function setApprovedCoachUid(uid: string, approved: boolean): void {
  const next = new Set(readApprovedCoachUids());
  if (approved) next.add(uid);
  else next.delete(uid);
  writeStorage(APPROVED_COACH_UIDS_KEY, JSON.stringify([...next]));
}

export default function App() {
  const [appState, setAppState] = useState<AppState>(() => {
    let base = applyCourtScoreDrafts(normalizeState(readStorage(STORAGE_KEY, null, true)));
    const legacyLocked = readStorage<unknown>(DETAILS_LOCK_KEY, null, true);
    if (Array.isArray(legacyLocked) && legacyLocked.length > 0) {
      const legacySet = new Set(legacyLocked.filter((id): id is string => typeof id === 'string'));
      try {
        localStorage.removeItem(DETAILS_LOCK_KEY);
      } catch {
        // Ignore storage errors
      }
      if (legacySet.size > 0) {
        base = {
          ...base,
          teams: base.teams.map((t) =>
            legacySet.has(t.id) ? { ...t, matchInfo: { ...t.matchInfo, locked: true } } : t
          )
        };
      }
    }
    return base;
  });
  const [isMatchDayMode, setIsMatchDayMode] = useState<boolean>(() => readStorage<string>(MATCH_DAY_MODE_KEY, '0') === '1');
  const [isMatchDayInfoOpen, setIsMatchDayInfoOpen] = useState(false);
  const [currentStep, setCurrentStep] = useState<StepId>(0);
  const [checkInSubTab, setCheckInSubTab] = useState<CheckInSubTab>('details');
  const [exportSubTab, setExportSubTab] = useState<ExportSubTab>('messages');
  const [exportMessageMode, setExportMessageMode] = useState<ExportMessageMode>('lineup');
  const [checkInTextMode, setCheckInTextMode] = useState<CheckInTextMode>('initial');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => readStorage<string>(DARK_MODE_KEY, '0') === '1');
  const [openCourtMenuId, setOpenCourtMenuId] = useState<string | null>(null);
  const [swapSource, setSwapSource] = useState<SlotRef | null>(null);
  const [activeSlotPicker, setActiveSlotPicker] = useState<SlotRef | null>(null);
  const [activeScorecardCourtId, setActiveScorecardCourtId] = useState<string | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('hub');
  const [settingsTemplateTab, setSettingsTemplateTab] = useState<TemplateKey>('availability');
  const [pendingDeletePlayerId, setPendingDeletePlayerId] = useState<string | null>(null);
  const [pendingDeleteTeamId, setPendingDeleteTeamId] = useState<string | null>(null);
  const [settingsFileError, setSettingsFileError] = useState('');
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [selectedResetTeamIds, setSelectedResetTeamIds] = useState<Set<string>>(() => new Set([appState.activeTeamId]));
  const [isLogTeamPickerOpen, setIsLogTeamPickerOpen] = useState(false);
  const [selectedLogTeamIds, setSelectedLogTeamIds] = useState<Set<string>>(() => new Set([appState.activeTeamId]));
  const [sessionLoggedTeamIds, setSessionLoggedTeamIds] = useState<Set<string>>(() => new Set());
  const [newTeamName, setNewTeamName] = useState('');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerGender, setNewPlayerGender] = useState('M');
  const [toastMessage, setToastMessage] = useState('');
  const [toastAction, setToastAction] = useState<ToastAction | null>(null);
  const [isJttGuideOpen, setIsJttGuideOpen] = useState(false);
  const [lastDeletedMatch, setLastDeletedMatch] = useState<{
    teamId: string;
    index: number;
    match: MatchHistoryEntry;
  } | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quickScoreRefs = useRef<Array<HTMLInputElement | null>>([]);
  const headerSwipeStartRef = useRef<HeaderSwipeState | null>(null);
  const headerDidSwipeRef = useRef(false);
  const sharedNotificationPrefsRef = useRef<NotificationPrefs>(readNotificationPrefs());
  const resetBackgroundPushRef = useRef<() => void>(() => {});
  const canManageAdminRef = useRef(true);

  const theme = THEME;
  const ui = getUiStyles(isDarkMode, theme);

  const activeTeamIdx = Math.max(
    0,
    appState.teams.findIndex((t) => t.id === appState.activeTeamId)
  );
  const activeTeam = appState.teams[activeTeamIdx] || appState.teams[0];

  const [syncAuth, setSyncAuth] = useState<{
    canSyncCloud: boolean;
    canBootstrapOwnWorkspace: boolean;
  }>({
    canSyncCloud: false,
    canBootstrapOwnWorkspace: false
  });
  const isAppUnlockedRef = useRef(false);

  const appStateRef = useRef<AppState>(appState);
  appStateRef.current = appState;

  useEffect(() => {
    if (isAppUnlockedRef.current) {
      writeStorage(STORAGE_KEY, JSON.stringify(appState));
    }
  }, [appState]);
  useEffect(() => {
    const flushState = () => {
      if (isAppUnlockedRef.current) {
        writeStorage(STORAGE_KEY, JSON.stringify(appStateRef.current));
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushState();
    };
    window.addEventListener('pagehide', flushState);
    window.addEventListener('beforeunload', flushState);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushState);
      window.removeEventListener('beforeunload', flushState);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);
  useEffect(() => {
    writeStorage(DARK_MODE_KEY, isDarkMode ? '1' : '0');
    document.documentElement.classList.toggle('dark', isDarkMode);
  }, [isDarkMode]);
  useEffect(() => {
    writeStorage(MATCH_DAY_MODE_KEY, isMatchDayMode ? '1' : '0');
  }, [isMatchDayMode]);

  const showToast = (msg: string, action?: ToastAction) => {
    setToastMessage(msg);
    setToastAction(action || null);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage('');
      setToastAction(null);
    }, action ? 8000 : 2600);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const updateActiveTeam = (updater: (t: Team) => Team) => {
    setAppState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => (t.id === prev.activeTeamId ? updater(t) : t))
    }));
  };

  const updateCourtById = (courtId: string, updater: (c: Court) => Court) => {
    setAppState((prev) => {
      let updatedCourt: Court | null = null;
      const next: AppState = {
        ...prev,
        teams: prev.teams.map((t) => {
          if (t.id !== prev.activeTeamId) return t;
          return {
            ...t,
            courts: t.courts.map((c) => {
              if (c.id !== courtId) return c;
              updatedCourt = updater(c);
              return updatedCourt;
            })
          };
        })
      };
      if (updatedCourt) {
        saveCourtScoreDraft(prev.activeTeamId, updatedCourt);
      }
      writeStorage(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const scrollPageToTop = () => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  useEffect(() => {
    scrollPageToTop();
  }, [currentStep, checkInSubTab, exportSubTab]);

  const navigateStep = (step: StepId) => {
    if (!canManageAdminRef.current && step === 1) {
      setIsMatchDayInfoOpen(true);
      return;
    }
    setCurrentStep(step);
    setOpenCourtMenuId(null);
    setSwapSource(null);
    scrollPageToTop();
  };

  const selectTeam = (teamId: string) => {
    if (!appState.teams.some((t) => t.id === teamId)) return;
    setAppState((prev) => ({ ...prev, activeTeamId: teamId }));
    if (!sessionLoggedTeamIds.has(teamId)) {
      setSelectedLogTeamIds(new Set([teamId]));
    }
    setOpenCourtMenuId(null);
    setSwapSource(null);
    setIsLogTeamPickerOpen(false);
    setActiveSlotPicker(null);
    setActiveScorecardCourtId(null);
    setPendingDeletePlayerId(null);
  };

  const copyPlainText = async (text: string, label = 'Text') => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(`${label} copied to clipboard`);
        return;
      }
    } catch {
      // Fall back to execCommand below
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(`${label} copied to clipboard`);
    } catch {
      showToast('Could not copy text');
    }
    document.body.removeChild(ta);
  };

  const {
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
  } = useCloudSync({
    appState,
    appStateRef,
    setAppState,
    canSyncCloud: syncAuth.canSyncCloud,
    canBootstrapOwnWorkspace: syncAuth.canBootstrapOwnWorkspace,
    showToast,
    onWorkspaceSwitched: () => {
      setSessionLoggedTeamIds(new Set());
      setSwapSource(null);
      setActiveSlotPicker(null);
      setActiveScorecardCourtId(null);
      setOpenCourtMenuId(null);
    },
    onSignedOut: () => {
      setSyncAuth({ canSyncCloud: false, canBootstrapOwnWorkspace: false });
      resetBackgroundPushRef.current();
    }
  });

  const {
    accessMode,
    isAccessModeLoaded,
    isAppOwner,
    isUpdatingAccessMode,
    handleSetAppAccessMode
  } = useAppAccessMode({
    cloudUser,
    reportCloudError,
    showToast
  });

  const canUseOwnWorkspace = isAppOwner || accessMode === 'open';
  const isMatchDayPreview = isWorkspaceOwner && isMatchDayMode;
  const canManageAdmin = isWorkspaceOwner && !isMatchDayMode;
  canManageAdminRef.current = canManageAdmin;

  const exitMatchDayMode = () => {
    setIsMatchDayMode(false);
    showToast('Switched back to Head Coach view');
  };

  useEffect(() => {
    if (!canManageAdmin) {
      if (currentStep === 1) setCurrentStep(0);
      if (exportSubTab === 'messages') setExportSubTab('scorecard');
      if (isSettingsOpen && !canAccessSettingsTab(settingsTab, false)) {
        setSettingsTab('hub');
      }
    }
  }, [canManageAdmin, currentStep, exportSubTab, isSettingsOpen, settingsTab]);

  const openSettingsModal = (tab: SettingsTab = 'hub') => {
    if (!canAccessSettingsTab(tab, canManageAdmin)) {
      showToast('Head Coach only');
      return;
    }
    setSettingsTab(tab);
    setPendingDeletePlayerId(null);
    setPendingDeleteTeamId(null);
    setSettingsFileError('');
    setIsSettingsOpen(true);
  };

  const {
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
  } = useCoachInvites({
    cloudUser,
    isAuthReady,
    isCloudBusy,
    setIsCloudBusy,
    isWorkspaceOwner,
    canUseOwnWorkspace,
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
    onResetBackgroundPush: () => {
      setSyncAuth({ canSyncCloud: false, canBootstrapOwnWorkspace: false });
      resetBackgroundPushRef.current();
    }
  });

  const isSignedInVerified = Boolean(cloudUser?.emailVerified);
  const hasOfflineApprovedAccess = Boolean(
    isSignedInVerified &&
      cloudUser?.uid &&
      activeWorkspaceOwnerId &&
      activeWorkspaceOwnerId !== cloudUser.uid &&
      readApprovedCoachUids().includes(cloudUser.uid)
  );

  // Keep offline approved co-coach cache in sync whenever invites load from Firestore
  useEffect(() => {
    if (!isSignedInVerified || !cloudUser?.uid || !hasLoadedInvites) return;
    const isApprovedCoCoach = incomingInvites.some(
      (inv) =>
        inv.status === 'accepted' || (inv.status === 'pending' && inv.inviteMode !== 'link')
    );
    setApprovedCoachUid(cloudUser.uid, isApprovedCoCoach);
  }, [isSignedInVerified, cloudUser?.uid, hasLoadedInvites, incomingInvites]);

  const accessGateDecision = resolveAccessGate({
    accessMode,
    isAccessModeLoaded,
    isAuthReady,
    isSignedInVerified,
    isAppOwner,
    hasLoadedInvites,
    hasPendingInviteLink: Boolean(pendingInviteLinkId),
    hasOfflineApprovedAccess,
    incomingInvites,
    coCoachInviteModalState
  });

  const isAppUnlocked = accessGateDecision.kind === 'allow';
  isAppUnlockedRef.current = isAppUnlocked;

  // Fail-closed cloud sync authorization: never bootstrap a personal workspace during invite claim or unauthorized Private Club access
  useEffect(() => {
    const next = resolveCloudSyncAuthorization({
      accessMode,
      isAccessModeLoaded,
      isSignedInVerified,
      isAppOwner,
      hasPendingInviteLink: Boolean(pendingInviteLinkId),
      hasLoadedInvites,
      hasOfflineApprovedAccess,
      actorUid: cloudUser?.uid || null,
      targetOwnerId: effectiveWorkspaceOwnerId,
      incomingInvites
    });
    setSyncAuth((prev) =>
      prev.canSyncCloud === next.canSyncCloud &&
      prev.canBootstrapOwnWorkspace === next.canBootstrapOwnWorkspace
        ? prev
        : next
    );
  }, [
    accessMode,
    isAccessModeLoaded,
    isSignedInVerified,
    isAppOwner,
    pendingInviteLinkId,
    hasLoadedInvites,
    hasOfflineApprovedAccess,
    cloudUser?.uid,
    effectiveWorkspaceOwnerId,
    incomingInvites
  ]);

  const {
    activeRsvpPoll,
    activeRsvpResponses,
    isRsvpBusy,
    isRsvpPreviewOpen,
    setIsRsvpPreviewOpen,
    rsvpActivity,
    setRsvpActivity,
    handleCreateRsvpLink,
    handleToggleRsvpOpen,
    handleCopyRsvpLink
  } = useRsvpPolls({
    cloudUser,
    effectiveWorkspaceOwnerId,
    isWorkspaceOwner,
    activeTeam,
    appStateRef,
    setAppState,
    updateActiveTeam,
    notificationPrefsRef: sharedNotificationPrefsRef,
    ensureWorkspaceExistsInCloud,
    requestImmediateCloudPush,
    reportCloudError,
    showToast,
    copyPlainText,
    openSettingsModal,
    setCheckInSubTab,
    setCurrentStep
  });

  const {
    currentNow,
    updateAvailable,
    isCheckingUpdate,
    isUpdatingApp,
    lastUpdateCheckAt,
    applyUpdate,
    handleCheckForUpdates,
    isNotificationsOpen,
    setIsNotificationsOpen,
    notificationPrefs,
    notificationSupport,
    isBackgroundPushReady,
    setIsBackgroundPushReady,
    appNotifications,
    hasUnreadNotificationDot,
    openNotificationsModal,
    handleEnablePushNotifications,
    handleDisablePushNotifications,
    handleUpdateNotificationPrefs,
    handleSendTestNotification,
    handleOpenActivityItem
  } = useAppNotifications({
    appState,
    appStateRef,
    setAppState,
    activeTeam,
    sessionLoggedTeamIds,
    cloudUser,
    isAuthReady,
    effectiveWorkspaceOwnerId,
    isWorkspaceOwner: canManageAdmin,
    pendingIncomingInvites,
    requestedOutgoingInvites,
    rsvpActivity,
    setRsvpActivity,
    showToast,
    selectTeam,
    navigateStep,
    setCurrentStep,
    setCheckInSubTab,
    setCheckInTextMode,
    setExportSubTab,
    setSettingsTab,
    setIsSettingsOpen,
    openSettingsModal,
    setDismissedInviteModal,
    onOpenMatchDayInfo: () => setIsMatchDayInfoOpen(true)
  });

  sharedNotificationPrefsRef.current = notificationPrefs;
  resetBackgroundPushRef.current = () => setIsBackgroundPushReady(false);

  const isCoCoachInviteModalOpen = Boolean(coCoachInviteModalState);
  useEffect(() => {
    const anyModalOpen =
      isSettingsOpen ||
      isNotificationsOpen ||
      isResetModalOpen ||
      isMatchDayInfoOpen ||
      isCoCoachInviteModalOpen ||
      Boolean(activeSlotPicker) ||
      Boolean(activeScorecardCourtId);
    document.body.style.overflow = anyModalOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [
    isSettingsOpen,
    isNotificationsOpen,
    isResetModalOpen,
    isMatchDayInfoOpen,
    isCoCoachInviteModalOpen,
    activeSlotPicker,
    activeScorecardCourtId
  ]);

  useEffect(() => {
    if (!openCourtMenuId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      setOpenCourtMenuId(null);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [openCourtMenuId]);

  const deleteTeam = (teamId: string) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    if (appState.teams.length <= 1) return;
    setAppState((prev) => {
      const remaining = prev.teams.filter((tm) => tm.id !== teamId);
      if (remaining.length === 0) return prev;
      return {
        ...prev,
        teams: remaining,
        activeTeamId: prev.activeTeamId === teamId ? remaining[0].id : prev.activeTeamId
      };
    });
    clearTeamScoreDrafts([teamId]);
    setSessionLoggedTeamIds((prev) => {
      const next = new Set(prev);
      next.delete(teamId);
      return next;
    });
    setSelectedResetTeamIds((prev) => {
      const next = new Set(prev);
      next.delete(teamId);
      return next;
    });
    setSelectedLogTeamIds((prev) => {
      const next = new Set(prev);
      next.delete(teamId);
      return next;
    });
    showToast('Team deleted');
  };

  const cycleTeam = (delta: number, announce = false) => {
    if (appState.teams.length <= 1) return;
    const nextIdx = (activeTeamIdx + delta + appState.teams.length) % appState.teams.length;
    const target = appState.teams[nextIdx];
    selectTeam(target.id);
    if (announce) {
      showToast(`Switched to ${target.name}`);
    }
  };

  const handleHeaderTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (appState.teams.length <= 1) return;
    const touch = e.touches?.[0];
    if (!touch) return;
    headerSwipeStartRef.current = { x: touch.clientX, y: touch.clientY, lastDx: 0, locked: null };
    headerDidSwipeRef.current = false;
  };

  const handleHeaderTouchMove = (e: TouchEvent<HTMLElement>) => {
    const start = headerSwipeStartRef.current;
    const touch = e.touches?.[0];
    if (!start || !touch || appState.teams.length <= 1) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      start.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    }
    if (start.locked === 'x') {
      headerDidSwipeRef.current = true;
      start.lastDx = dx;
    }
  };

  const handleHeaderTouchEnd = () => {
    const start = headerSwipeStartRef.current;
    if (start?.locked === 'x') {
      if (start.lastDx <= -32) cycleTeam(1, true);
      else if (start.lastDx >= 32) cycleTeam(-1, true);
    }
    headerSwipeStartRef.current = null;
    setTimeout(() => {
      headerDidSwipeRef.current = false;
    }, 60);
  };

  const handleHeaderClickCapture = (e: ReactMouseEvent<HTMLElement>) => {
    if (headerDidSwipeRef.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const openResetConfirmModal = () => {
    if (!canManageAdmin) return showToast('Head Coach only');
    setSelectedResetTeamIds(new Set([activeTeam.id]));
    setIsResetModalOpen(true);
  };

  const toggleResetTeamSelection = (teamId: string) => {
    setSelectedResetTeamIds((prev) => {
      const next = new Set(prev);
      if (next.has(teamId)) {
        if (next.size > 1) next.delete(teamId);
      } else {
        next.add(teamId);
      }
      return next;
    });
  };

  const confirmFullReset = (options: WrapUpWeekOptions) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const ids = new Set(selectedResetTeamIds.size > 0 ? selectedResetTeamIds : [activeTeam.id]);
    const targetTeams = appState.teams.filter((t) => ids.has(t.id));
    const pollsToClose = targetTeams
      .filter((t) => Boolean(t.rsvpPollId))
      .map((t) => t.rsvpPollId as string);

    const teamCanLog = (team: Team): boolean => {
      if (sessionLoggedTeamIds.has(team.id)) return false;
      const scores = computeScorecardTotals(team);
      if (scores.hasAnyScore) return true;
      if (team.courts.some((c) => c.slots.some(Boolean))) return true;
      return Boolean(team.matchInfo.opponent.trim());
    };

    const loggedCount = options.logBeforeReset
      ? targetTeams.filter((t) => teamCanLog(t)).length
      : 0;
    const loadedNextCount = options.loadNextScheduled
      ? targetTeams.filter((t) => (t.schedule?.length || 0) > 0).length
      : 0;

    const previousTeams = new Map(
      targetTeams.map((t) => [
        t.id,
        {
          courts: t.courts.map((c) => ({ ...c, slots: [...c.slots], oppNames: [...(c.oppNames || [])] })),
          players: t.players.map((p) => ({ ...p })),
          matchInfo: { ...t.matchInfo },
          history: t.history.map((h) => ({ ...h })),
          schedule: (t.schedule || []).map((s) => ({ ...s })),
          rsvpPollId: t.rsvpPollId
        }
      ])
    );
    const previousLoggedIds = new Set(sessionLoggedTeamIds);

    setAppState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => {
        if (!ids.has(t.id)) return t;
        const { rsvpPollId: _clearedPoll, ...restTeam } = t;
        const nextHistory =
          options.logBeforeReset && teamCanLog(t)
            ? [buildMatchHistoryEntry(t), ...t.history]
            : t.history;
        const currentSchedule = t.schedule || [];
        const shouldLoadNext = options.loadNextScheduled && currentSchedule.length > 0;
        const nextMatchInfo = shouldLoadNext
          ? applyScheduledMatchToInfo(t.matchInfo, currentSchedule[0])
          : {
              ...t.matchInfo,
              opponent: '',
              location: '',
              homeAway: 'Home' as const,
              date: '',
              checkInTime: '',
              doublesTime: '',
              singlesTime: '',
              locked: false,
              lineupLocked: false
            };
        const nextSchedule = shouldLoadNext ? currentSchedule.slice(1) : currentSchedule;
        return {
          ...restTeam,
          history: nextHistory,
          schedule: nextSchedule,
          courts: createDefaultCourts(),
          players: t.players.map((p) => {
            const { availabilityWindow: _w, rsvpNote: _n, rsvpUpdatedAtMs: _ts, ...basePlayer } = p;
            return { ...basePlayer, status: 'pending', available: false };
          }),
          matchInfo: nextMatchInfo
        };
      })
    }));
    if (cloudUser && cloudUser.emailVerified && pollsToClose.length > 0) {
      pollsToClose.forEach((pollId) => {
        void setRsvpPollOpenState(pollId, false, cloudUser.uid).catch(() => {});
      });
    }
    clearTeamScoreDrafts(ids);
    setSessionLoggedTeamIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
    setIsResetModalOpen(false);

    const teamLabel = `${ids.size} team${ids.size > 1 ? 's' : ''}`;
    const summaryParts: string[] = [];
    if (loggedCount > 0) summaryParts.push(`Logged ${loggedCount}`);
    summaryParts.push(`reset ${teamLabel}`);
    if (loadedNextCount > 0) {
      summaryParts.push(
        loadedNextCount === 1 ? 'loaded next match' : `loaded ${loadedNextCount} next matches`
      );
    }
    const toastMessage =
      summaryParts.length > 1
        ? `${summaryParts[0].charAt(0).toUpperCase()}${summaryParts[0].slice(1)} & ${summaryParts.slice(1).join(', ')}`
        : `Reset ${teamLabel} for next week`;

    showToast(toastMessage, {
      label: 'Undo',
      onClick: () => {
        setAppState((prev) => ({
          ...prev,
          teams: prev.teams.map((t) => {
            const snap = previousTeams.get(t.id);
            if (!snap) return t;
            return {
              ...t,
              courts: snap.courts,
              players: snap.players,
              matchInfo: snap.matchInfo,
              history: snap.history,
              schedule: snap.schedule,
              ...(snap.rsvpPollId ? { rsvpPollId: snap.rsvpPollId } : {})
            };
          })
        }));
        setSessionLoggedTeamIds(previousLoggedIds);
        showToast('Reset undone');
      }
    });
  };

  const {
    addScheduledMatches,
    updateScheduledMatch,
    removeScheduledMatch,
    loadScheduledMatch,
    isActiveDetailsLocked,
    isActiveLineupLocked,
    toggleDetailsLock,
    toggleLineupLock,
    updateMatchInfo,
    updateMatchDate,
    setPlayerStatus,
    clearPlayerAvailabilityWindow,
    clearPlayerRsvpNote,
    markAllStatus,
    assignPlayerToSlot,
    handleSwapTap,
    handleLineupDrop,
    smartAutoFillLineup,
    addCourt,
    moveCourtTimeSlot,
    toggleCourtDefault,
    removeCourt,
    handleQuickScoreInput,
    logActiveTeamFromScorecard,
    confirmLogSelectedTeams,
    restoreLoggedMatchSnapshot,
    deleteLoggedMatch,
    restoreDeletedMatch,
    permanentlyDeleteMatch,
    emptyDeletedMatches,
    updateLoggedMatch,
    addPastMatch
  } = useLineupMatchActions({
    appState,
    setAppState,
    activeTeam,
    updateActiveTeam,
    updateCourtById,
    isWorkspaceOwner: canManageAdmin,
    swapSource,
    setSwapSource,
    setOpenCourtMenuId,
    activeSlotPicker,
    setActiveSlotPicker,
    sessionLoggedTeamIds,
    setSessionLoggedTeamIds,
    selectedLogTeamIds,
    setIsLogTeamPickerOpen,
    setLastDeletedMatch,
    quickScoreRefs,
    showToast
  });

  const {
    importRosterCsvText,
    handleCsvRosterUpload,
    resetTemplateToDefault,
    addCoachContact,
    updateCoachContact,
    deleteCoachContact,
    downloadBackupJson,
    handleJsonBackupUpload
  } = useWorkspaceAdminActions({
    appState,
    appStateRef,
    setAppState,
    updateActiveTeam,
    cloudUser,
    isWorkspaceOwner: canManageAdmin,
    requestImmediateCloudPush,
    setSessionLoggedTeamIds,
    setSwapSource,
    setActiveSlotPicker,
    setActiveScorecardCourtId,
    setOpenCourtMenuId,
    setSettingsFileError,
    showToast
  });

  const m = activeTeam.matchInfo;
  const { inCount, pendingCount, outCount } = getAvailabilityCounts(activeTeam);
  const seasonRecord = computeSeasonRecord(activeTeam);
  const activeNonDefaultedCourts = activeTeam.courts.filter((c) => !c.isDefaulted);
  const totalSlots = activeNonDefaultedCourts.reduce((sum, c) => sum + c.slots.length, 0);
  const filledSlots = activeNonDefaultedCourts.reduce((sum, c) => sum + c.slots.filter(Boolean).length, 0);
  const openSlots = Math.max(0, totalSlots - filledSlots);
  const doublesCourts = activeTeam.courts.filter((c) => c.type !== 'Singles');
  const singlesCourts = activeTeam.courts.filter((c) => c.type === 'Singles');
  const { ourGames, oppGames, hasAnyScore } = computeScorecardTotals(activeTeam);
  const isTeamLogged = sessionLoggedTeamIds.has(activeTeam.id);
  const playerStats = computePlayerStats(activeTeam);
  const subs = getUnassignedAvailablePlayers(activeTeam);

  const activeCourtDrawer = activeScorecardCourtId
    ? activeTeam.courts.find((c) => c.id === activeScorecardCourtId) || null
    : null;
  const activeSlotCourt = activeSlotPicker
    ? activeTeam.courts.find((c) => c.id === activeSlotPicker.courtId) || null
    : null;

  const hasActiveMatchPassed = hasMatchTimePassed(m, currentNow);

  let homeNudge: HomeNudge | null = null;
  if (canManageAdmin && pendingCount > 0) {
    homeNudge = {
      text: `${pendingCount} player${pendingCount === 1 ? '' : 's'} still marked ? — send follow-up.`,
      action: 'Check-In',
      step: 1,
      checkInTab: 'messages'
    };
  } else if (openSlots > 0) {
    homeNudge = {
      text: `${openSlots} lineup spot${openSlots === 1 ? '' : 's'} still open for this match.`,
      action: 'Fill Spots',
      step: 2
    };
  } else if (hasActiveMatchPassed && (m.homeAway || 'Home') === 'Away' && filledSlots > 0 && !isTeamLogged) {
    homeNudge = {
      text: 'Away lineup ready — log players to History.',
      action: 'Log Lineup',
      step: 3,
      logNow: true
    };
  } else if (hasActiveMatchPassed && hasAnyScore && !isTeamLogged) {
    homeNudge = {
      text: `Match scored (${ourGames}-${oppGames}) — ready to log.`,
      action: 'Log Match',
      step: 3,
      logNow: true
    };
  }

  const activeCheckInTemplate =
    checkInTextMode === 'followup' ? appState.templates.followup : appState.templates.availability;
  const isActiveRsvpOpen = Boolean(activeTeam.rsvpPollId) && activeRsvpPoll?.isOpen !== false;
  const activeRsvpUrl = isActiveRsvpOpen && activeTeam.rsvpPollId ? buildRsvpUrl(activeTeam.rsvpPollId) : '';
  const activeCheckInMessage = attachRsvpLinkToMessage(
    applyTemplateTags(activeCheckInTemplate, activeTeam, activeRsvpUrl),
    activeCheckInTemplate,
    activeRsvpUrl
  );
  const lineupTextMessage = applyTemplateTags(appState.templates.lineup, activeTeam);
  const coachTextMessage = buildCoachTextMessage(activeTeam);

  if (fatalCloudError) {
    throw fatalCloudError;
  }

  if (accessGateDecision.kind !== 'allow') {
    return (
      <>
        <AccessGateScreen
          decision={accessGateDecision}
          accessMode={accessMode}
          userName={cloudUser?.displayName}
          userEmail={cloudUser?.email}
          isBusy={isCloudBusy}
          onSignIn={() => {
            void handleCloudSignIn();
          }}
          onSignOut={() => {
            void handleCloudSignOut();
          }}
          onSwitchAccount={() => {
            void handleSwitchAccountForInvite();
          }}
          onClaimInvite={(inv) => {
            void handleClaimCoachInviteLink(inv);
          }}
          onAcceptInvite={(inv) => {
            void handleAcceptCoachInvite(inv);
          }}
          onDeclineInvite={(inv) => {
            void handleDeclineCoachInvite(inv);
          }}
          onExitInviteToOpenApp={() => {
            clearPendingInviteLink();
            setDismissedInviteModal(true);
          }}
          isDarkMode={isDarkMode}
          setIsDarkMode={setIsDarkMode}
          theme={theme}
          ui={ui}
        />
        {toastMessage && (
          <div className="fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-[60] px-4 flex justify-center pointer-events-none">
            <div
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="pointer-events-auto px-4 py-2.5 border border-white/20 rounded-full text-sm font-extrabold shadow-2xl max-w-full flex items-center gap-3"
              style={{
                backgroundColor: theme.dark900,
                color: theme.accent400
              }}
            >
              <span className="truncate">{toastMessage}</span>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col font-sans transition-colors"
      style={{ backgroundColor: isDarkMode ? '#070D17' : theme.bg, color: isDarkMode ? '#F1F5F9' : '#0F172A' }}
    >
      {/* DESKTOP LEFT SIDEBAR & MOBILE LANDSCAPE RAIL NAVIGATION */}
      <DesktopSidebar
        teams={appState.teams}
        activeTeam={activeTeam}
        currentStep={currentStep}
        navigateStep={navigateStep}
        selectTeam={selectTeam}
        sessionLoggedTeamIds={sessionLoggedTeamIds}
        isWorkspaceOwner={canManageAdmin}
        isMatchDayPreview={isMatchDayPreview}
        onExitMatchDayMode={exitMatchDayMode}
        hasUnreadNotificationDot={hasUnreadNotificationDot}
        notificationsCount={appNotifications.length}
        openNotificationsModal={openNotificationsModal}
        openSettingsModal={openSettingsModal}
        isDarkMode={isDarkMode}
        theme={theme}
      />
      <MobileLandscapeRail
        currentStep={currentStep}
        navigateStep={navigateStep}
        isWorkspaceOwner={canManageAdmin}
        isDarkMode={isDarkMode}
        theme={theme}
      />

      {/* STICKY TOP HEADER & TEAM SWITCHER BAR (PORTRAIT MOBILE / TABLET) */}
      <header className="lg:hidden phone-landscape:hidden sticky top-0 z-40">
        <div
          onTouchStart={handleHeaderTouchStart}
          onTouchMove={handleHeaderTouchMove}
          onTouchEnd={handleHeaderTouchEnd}
          onTouchCancel={handleHeaderTouchEnd}
          onClickCapture={handleHeaderClickCapture}
          className={`border-b backdrop-blur-md touch-pan-y pt-[env(safe-area-inset-top)] transition-colors ${
            isDarkMode
              ? 'bg-[#0B192C]/95 border-slate-800/90 text-white'
              : 'bg-white/95 border-slate-200/80 text-slate-900'
          }`}
        >
          <div className="max-w-lg md:max-w-3xl lg:max-w-6xl mx-auto px-3.5 md:px-6 h-14 flex items-center justify-between gap-2.5">
            <h1 className="sr-only">JTT Lineup Builder</h1>
            <div className="flex-1 min-w-0 flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-2xs"
                style={{ backgroundColor: theme.dark900, color: theme.accent400 }}
              >
                <TennisBall className="w-[18px] h-[18px]" />
              </span>
              <span className="text-[15px] font-extrabold tracking-tight truncate">
                {activeTeam.name}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isMatchDayPreview && (
                <button
                  type="button"
                  onClick={exitMatchDayMode}
                  aria-label="Match-Day Mode preview is active. Tap to return to Head Coach view."
                  className={`min-h-[44px] px-3 py-1 rounded-full border text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition active:scale-95 ${
                    isDarkMode
                      ? 'bg-[#C4E62D]/15 hover:bg-[#C4E62D]/25 border-[#C4E62D]/35 text-[#C4E62D]'
                      : 'bg-lime-100 hover:bg-lime-200/80 border-lime-300 text-[#0B192C]'
                  }`}
                >
                  <span>Match-Day</span>
                  <X className="w-3.5 h-3.5 shrink-0 opacity-75" />
                </button>
              )}
              <button
                type="button"
                onClick={openNotificationsModal}
                aria-label={
                  hasUnreadNotificationDot
                    ? `Notifications (${appNotifications.length} active)`
                    : 'Notifications'
                }
                className={`relative w-11 h-11 rounded-full border flex items-center justify-center transition active:scale-95 ${
                  isDarkMode
                    ? 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                    : 'bg-white hover:bg-slate-50 border-slate-200/90 text-slate-700 shadow-2xs'
                }`}
              >
                <Bell className="w-[19px] h-[19px]" />
                {hasUnreadNotificationDot && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#0B192C]"
                  />
                )}
              </button>
              <button
                type="button"
                onClick={() => openSettingsModal('hub')}
                aria-label="Settings"
                className={`w-11 h-11 rounded-full border flex items-center justify-center transition active:scale-95 ${
                  isDarkMode
                    ? 'bg-white/10 hover:bg-white/15 border-white/15'
                    : 'bg-[#0B192C] hover:bg-[#132542] border-[#0B192C] shadow-2xs'
                }`}
                style={{ color: theme.accent400 }}
              >
                <Settings className="w-[19px] h-[19px]" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT VIEWPORT */}
      <div className="flex-1 flex flex-col min-w-0 phone-landscape:pl-[calc(4rem+env(safe-area-inset-left))] lg:pl-56 xl:pl-64">
        <main className="flex-1 flex flex-col w-full mx-auto pt-3.5 md:pt-5 lg:pt-0 phone-landscape:pt-1.5 pb-[calc(6.75rem+max(1.25rem,env(safe-area-inset-bottom)))] lg:pb-0 phone-landscape:pb-3 px-3.5 md:px-6 lg:px-0 phone-landscape:pl-3 phone-landscape:pr-[max(0.75rem,env(safe-area-inset-right))] max-w-lg md:max-w-3xl lg:max-w-none phone-landscape:max-w-none">
          {/* SLIM IN-FLOW TOP CONTEXT BAR FOR MOBILE LANDSCAPE (scrolls naturally, full-size controls) */}
          <div className="hidden phone-landscape:flex items-center justify-between gap-2 mb-2 min-h-[34px] shrink-0">
            <div className="flex-1 min-w-0 flex items-center gap-2">
              {currentStep !== 0 && appState.teams.length > 1 ? (
                <TeamSwitcherBar
                  teams={appState.teams}
                  activeTeamId={activeTeam.id}
                  selectTeam={selectTeam}
                  sessionLoggedTeamIds={sessionLoggedTeamIds}
                  isDarkMode={isDarkMode}
                  theme={theme}
                />
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                    style={{ backgroundColor: theme.dark900, color: theme.accent400 }}
                  >
                    <TennisBall className="w-3.5 h-3.5" />
                  </span>
                  <span
                    className={`text-xs font-extrabold tracking-tight truncate ${
                      isDarkMode ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    {activeTeam.name}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isMatchDayPreview && (
                <button
                  type="button"
                  onClick={exitMatchDayMode}
                  aria-label="Match-Day Mode preview is active. Tap to return to Head Coach view."
                  className={`h-9 px-2.5 rounded-full border text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap transition active:scale-95 ${
                    isDarkMode
                      ? 'bg-[#C4E62D]/15 hover:bg-[#C4E62D]/25 border-[#C4E62D]/35 text-[#C4E62D]'
                      : 'bg-lime-100 hover:bg-lime-200/80 border-lime-300 text-[#0B192C]'
                  }`}
                >
                  <span>Match-Day</span>
                  <X className="w-3 h-3 shrink-0 opacity-75" />
                </button>
              )}
              <button
                type="button"
                onClick={openNotificationsModal}
                aria-label={
                  hasUnreadNotificationDot
                    ? `Notifications (${appNotifications.length} active)`
                    : 'Notifications'
                }
                className={`relative w-9 h-9 rounded-full border flex items-center justify-center transition active:scale-95 ${
                  isDarkMode
                    ? 'bg-[#0F1B2E] border-slate-800 text-slate-200 hover:bg-[#132238]'
                    : 'bg-white border-slate-200/90 text-slate-700 shadow-2xs hover:bg-slate-50'
                }`}
              >
                <Bell className="w-4 h-4" />
                {hasUnreadNotificationDot && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2 right-2 w-2 h-2 rounded-full"
                    style={{
                      backgroundColor: isDarkMode ? theme.accent400 : '#059669'
                    }}
                  />
                )}
              </button>
              <button
                type="button"
                onClick={() => openSettingsModal('hub')}
                aria-label="Settings"
                className={`w-9 h-9 rounded-full border flex items-center justify-center transition active:scale-95 ${
                  isDarkMode
                    ? 'bg-[#0F1B2E] border-slate-800 text-slate-200 hover:bg-[#132238]'
                    : 'bg-white border-slate-200/90 text-slate-700 shadow-2xs hover:bg-slate-50'
                }`}
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>

          <OfflineIndicator isDarkMode={isDarkMode} edgeToEdgeDesktop />
            {currentStep === 0 && (
              <HomeTab
                teams={appState.teams}
                activeTeam={activeTeam}
                selectTeam={selectTeam}
                seasonRecord={seasonRecord}
                inCount={inCount}
                pendingCount={pendingCount}
                outCount={outCount}
                isTeamLogged={isTeamLogged}
                isDetailsLocked={isActiveDetailsLocked}
                sessionLoggedTeamIds={sessionLoggedTeamIds}
                doublesCourts={doublesCourts}
                singlesCourts={singlesCourts}
                subs={subs}
                homeNudge={homeNudge}
                openResetConfirmModal={openResetConfirmModal}
                logActiveTeamFromScorecard={logActiveTeamFromScorecard}
                navigateStep={navigateStep}
                setCheckInSubTab={setCheckInSubTab}
                setCheckInTextMode={setCheckInTextMode}
                setExportSubTab={setExportSubTab}
                setExportMessageMode={setExportMessageMode}
                onOpenCourtSlotPicker={(courtId, slotIdx) => {
                  if (isActiveLineupLocked) {
                    showToast('Lineup is locked — unlock on the Lineup tab to edit');
                    return;
                  }
                  setActiveSlotPicker({ courtId, slotIdx });
                }}
                onOpenCourtScorecard={(courtId) => setActiveScorecardCourtId(courtId)}
                onOpenMatchDayInfo={() => setIsMatchDayInfoOpen(true)}
                isWorkspaceOwner={canManageAdmin}
                isDarkMode={isDarkMode}
                theme={theme}
                ui={ui}
              />
            )}

            <Suspense
              fallback={
                <div className="py-16 flex items-center justify-center" aria-busy="true">
                  <span
                    className={`w-6 h-6 rounded-full border-2 animate-spin ${
                      isDarkMode
                        ? 'border-slate-700 border-t-emerald-400'
                        : 'border-slate-300 border-t-[#0B192C]'
                    }`}
                  />
                </div>
              }
            >
              {currentStep === 1 && (
                <CheckInTab
                  activeTeam={activeTeam}
                  teamCount={appState.teams.length}
                  checkInSubTab={checkInSubTab}
                  setCheckInSubTab={setCheckInSubTab}
                  checkInTextMode={checkInTextMode}
                  setCheckInTextMode={setCheckInTextMode}
                  inCount={inCount}
                  pendingCount={pendingCount}
                  outCount={outCount}
                  activeCheckInMessage={activeCheckInMessage}
                  activeCheckInTemplate={activeCheckInTemplate}
                  updateMatchInfo={updateMatchInfo}
                  updateMatchDate={updateMatchDate}
                  isDetailsLocked={isActiveDetailsLocked}
                  onToggleDetailsLock={toggleDetailsLock}
                  onAddScheduledMatches={addScheduledMatches}
                  onUpdateScheduledMatch={updateScheduledMatch}
                  onRemoveScheduledMatch={removeScheduledMatch}
                  onLoadScheduledMatch={loadScheduledMatch}
                  setPlayerStatus={setPlayerStatus}
                  onClearPlayerWindow={clearPlayerAvailabilityWindow}
                  onClearPlayerNote={clearPlayerRsvpNote}
                  markAllStatus={markAllStatus}
                  copyPlainText={copyPlainText}
                  setSettingsTemplateTab={setSettingsTemplateTab}
                  openSettingsModal={openSettingsModal}
                  isCloudSignedIn={Boolean(cloudUser && cloudUser.emailVerified)}
                  activeRsvpPoll={activeRsvpPoll}
                  rsvpResponseCount={activeRsvpResponses.length}
                  isRsvpBusy={isRsvpBusy}
                  onCreateRsvpLink={() => {
                    void handleCreateRsvpLink();
                  }}
                  onToggleRsvpOpen={() => {
                    void handleToggleRsvpOpen();
                  }}
                  onCopyRsvpLink={handleCopyRsvpLink}
                  onPreviewRsvp={() => setIsRsvpPreviewOpen(true)}
                  getPlayerRsvpUrl={(playerIdOrIds?: string | string[]) =>
                    activeTeam.rsvpPollId ? buildRsvpUrl(activeTeam.rsvpPollId, playerIdOrIds) : ''
                  }
                  onOpenJttGuide={() => setIsJttGuideOpen(true)}
                  isWorkspaceOwner={canManageAdmin}
                  showToast={showToast}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  ui={ui}
                />
              )}

              {currentStep === 2 && (
                <LineupTab
                  activeTeam={activeTeam}
                  playerStats={playerStats}
                  subs={subs}
                  swapSource={swapSource}
                  setSwapSource={setSwapSource}
                  openCourtMenuId={openCourtMenuId}
                  setOpenCourtMenuId={setOpenCourtMenuId}
                  isLineupLocked={isActiveLineupLocked}
                  onToggleLineupLock={toggleLineupLock}
                  showToast={showToast}
                  setActiveSlotPicker={setActiveSlotPicker}
                  smartAutoFillLineup={smartAutoFillLineup}
                  addCourt={addCourt}
                  moveCourtTimeSlot={moveCourtTimeSlot}
                  toggleCourtDefault={toggleCourtDefault}
                  removeCourt={removeCourt}
                  handleSwapTap={handleSwapTap}
                  onLineupDrop={handleLineupDrop}
                  onOpenJttGuide={() => setIsJttGuideOpen(true)}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  ui={ui}
                />
              )}

              {currentStep === 3 && (
                <ExportTab
                  activeTeam={activeTeam}
                  teams={appState.teams}
                  doublesCourts={doublesCourts}
                  singlesCourts={singlesCourts}
                  subs={subs}
                  playerStats={playerStats}
                  ourGames={ourGames}
                  oppGames={oppGames}
                  exportSubTab={exportSubTab}
                  setExportSubTab={setExportSubTab}
                  exportMessageMode={exportMessageMode}
                  setExportMessageMode={setExportMessageMode}
                  quickScoreRefs={quickScoreRefs}
                  handleQuickScoreInput={handleQuickScoreInput}
                  setActiveScorecardCourtId={setActiveScorecardCourtId}
                  isLogTeamPickerOpen={isLogTeamPickerOpen}
                  setIsLogTeamPickerOpen={setIsLogTeamPickerOpen}
                  selectedLogTeamIds={selectedLogTeamIds}
                  setSelectedLogTeamIds={setSelectedLogTeamIds}
                  confirmLogSelectedTeams={confirmLogSelectedTeams}
                  deleteLoggedMatch={deleteLoggedMatch}
                  restoreDeletedMatch={restoreDeletedMatch}
                  permanentlyDeleteMatch={permanentlyDeleteMatch}
                  emptyDeletedMatches={emptyDeletedMatches}
                  lastDeletedMatch={lastDeletedMatch}
                  onUndoDeleteMatch={() => {
                    if (lastDeletedMatch) restoreLoggedMatchSnapshot(lastDeletedMatch);
                  }}
                  onDismissDeletedMatch={() => setLastDeletedMatch(null)}
                  updateLoggedMatch={updateLoggedMatch}
                  addPastMatch={addPastMatch}
                  lineupTextMessage={lineupTextMessage}
                  lineupTemplate={appState.templates.lineup}
                  coachTextMessage={coachTextMessage}
                  coachContacts={appState.coachContacts || []}
                  onAddCoachContact={addCoachContact}
                  onUpdateCoachContact={updateCoachContact}
                  onDeleteCoachContact={deleteCoachContact}
                  copyPlainText={copyPlainText}
                  setSettingsTemplateTab={setSettingsTemplateTab}
                  openSettingsModal={openSettingsModal}
                  isTeamLogged={isTeamLogged}
                  logActiveTeamFromScorecard={logActiveTeamFromScorecard}
                  isDetailsLocked={isActiveDetailsLocked}
                  isLineupLocked={isActiveLineupLocked}
                  onOpenMatchDetails={() => {
                    if (canManageAdmin) {
                      setCheckInSubTab('details');
                      navigateStep(1);
                    } else {
                      setIsMatchDayInfoOpen(true);
                    }
                  }}
                  onOpenLineup={() => navigateStep(2)}
                  isWorkspaceOwner={canManageAdmin}
                  showToast={showToast}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  ui={ui}
                />
              )}
            </Suspense>
        </main>
      </div>

      {/* FIXED BOTTOM NAVIGATION DOCK */}
      <BottomDock
        currentStep={currentStep}
        navigateStep={navigateStep}
        teams={appState.teams}
        activeTeam={activeTeam}
        selectTeam={selectTeam}
        sessionLoggedTeamIds={sessionLoggedTeamIds}
        isWorkspaceOwner={canManageAdmin}
        isDarkMode={isDarkMode}
        theme={theme}
        ui={ui}
      />

      {/* MODALS & DRAWERS (LAZY-LOADED ON DEMAND) */}
      <Suspense fallback={null}>
        {isResetModalOpen && (
          <ResetWeekModal
            teams={appState.teams}
            selectedResetTeamIds={selectedResetTeamIds}
            setSelectedResetTeamIds={setSelectedResetTeamIds}
            toggleResetTeamSelection={toggleResetTeamSelection}
            sessionLoggedTeamIds={sessionLoggedTeamIds}
            confirmFullReset={confirmFullReset}
            onClose={() => setIsResetModalOpen(false)}
            isDarkMode={isDarkMode}
            theme={theme}
            ui={ui}
          />
        )}

        {activeSlotPicker && activeSlotCourt && (
          <SlotPickerModal
            activeTeam={activeTeam}
            activeSlotPicker={activeSlotPicker}
            activeSlotCourt={activeSlotCourt}
            playerStats={playerStats}
            assignPlayerToSlot={assignPlayerToSlot}
            onToggleCourtDefault={() => toggleCourtDefault(activeSlotCourt.id)}
            onClose={() => setActiveSlotPicker(null)}
            isDarkMode={isDarkMode}
            theme={theme}
            ui={ui}
          />
        )}

        {activeCourtDrawer && (
          <ScorecardCourtDrawer
            activeTeam={activeTeam}
            activeCourtDrawer={activeCourtDrawer}
            updateCourtById={updateCourtById}
            onToggleCourtDefault={
              !isActiveLineupLocked ? () => toggleCourtDefault(activeCourtDrawer.id) : undefined
            }
            onClose={() => setActiveScorecardCourtId(null)}
            ui={ui}
          />
        )}

        {isNotificationsOpen && (
          <NotificationsModal
            notifications={appNotifications}
            rsvpActivity={rsvpActivity}
            onOpenActivityItem={handleOpenActivityItem}
            onClearRsvpActivity={() => setRsvpActivity([])}
            notificationPrefs={notificationPrefs}
            notificationSupport={notificationSupport}
            isSignedIn={Boolean(cloudUser?.emailVerified)}
            isBackgroundPushReady={isBackgroundPushReady}
            onEnablePushNotifications={() => {
              void handleEnablePushNotifications();
            }}
            onDisablePushNotifications={handleDisablePushNotifications}
            onUpdateNotificationPrefs={handleUpdateNotificationPrefs}
            onSendTestNotification={() => {
              void handleSendTestNotification();
            }}
            updateAvailable={updateAvailable}
            isCheckingUpdate={isCheckingUpdate}
            lastUpdateCheckAt={lastUpdateCheckAt}
            onCheckForUpdates={() => {
              void handleCheckForUpdates();
            }}
            onClose={() => setIsNotificationsOpen(false)}
            isDarkMode={isDarkMode}
            theme={theme}
            ui={ui}
          />
        )}

        {isSettingsOpen && (
          <SettingsModal
            appState={appState}
            setAppState={setAppState}
            activeTeam={activeTeam}
            updateActiveTeam={updateActiveTeam}
            selectTeam={selectTeam}
            deleteTeam={deleteTeam}
            settingsTab={settingsTab}
            setSettingsTab={setSettingsTab}
            settingsTemplateTab={settingsTemplateTab}
            setSettingsTemplateTab={setSettingsTemplateTab}
            newPlayerName={newPlayerName}
            setNewPlayerName={setNewPlayerName}
            newPlayerGender={newPlayerGender}
            setNewPlayerGender={setNewPlayerGender}
            newTeamName={newTeamName}
            setNewTeamName={setNewTeamName}
            cloudUser={cloudUser}
            isAuthReady={isAuthReady}
            isCloudBusy={isCloudBusy}
            isWorkspaceOwner={isWorkspaceOwner}
            canManageAdmin={canManageAdmin}
            isAppOwner={isAppOwner}
            accessMode={accessMode}
            isUpdatingAccessMode={isUpdatingAccessMode}
            canUseOwnWorkspace={canUseOwnWorkspace}
            effectiveWorkspaceOwnerId={effectiveWorkspaceOwnerId}
            activeSharedOwnerName={activeSharedInvite?.ownerName || ''}
            outgoingInvites={outgoingInvites}
            incomingInvites={incomingInvites}
            newCoachName={newCoachName}
            setNewCoachName={setNewCoachName}
            newCoachPhone={newCoachPhone}
            setNewCoachPhone={setNewCoachPhone}
            invitePhonesMap={invitePhonesMap}
            onCloudSignIn={handleCloudSignIn}
            onCloudSignOut={handleCloudSignOut}
            onPushLocalToCloud={handlePushLocalToCloud}
            onSetAppAccessMode={(mode) => {
              void handleSetAppAccessMode(mode);
            }}
            onSwitchWorkspace={handleSwitchWorkspace}
            onCreateTextCoCoachInvite={() => {
              void handleCreateTextCoCoachInvite();
            }}
            onTextCoCoachInvite={(inv) => {
              handleTextCoCoachInvite(inv);
            }}
            onApproveCoCoachRequest={(inv) => {
              void handleApproveCoCoachRequest(inv);
            }}
            onDeclineCoCoachRequest={(inv) => {
              void handleDeclineCoCoachRequest(inv);
            }}
            onResendCoCoachInvite={(inv) => {
              void handleResendCoCoachInvite(inv);
            }}
            onShareCoCoachInvite={(inv) => {
              void handleShareCoCoachInvite(inv);
            }}
            onAcceptCoachInvite={(inv) => {
              void handleAcceptCoachInvite(inv);
            }}
            onDeclineCoachInvite={(inv) => {
              void handleDeclineCoachInvite(inv);
            }}
            onRemoveCoCoach={handleRemoveCoCoach}
            onLeaveSharedWorkspace={handleLeaveSharedWorkspace}
            pendingDeletePlayerId={pendingDeletePlayerId}
            setPendingDeletePlayerId={setPendingDeletePlayerId}
            pendingDeleteTeamId={pendingDeleteTeamId}
            setPendingDeleteTeamId={setPendingDeleteTeamId}
            settingsFileError={settingsFileError}
            setSettingsFileError={setSettingsFileError}
            isMatchDayMode={isMatchDayMode}
            setIsMatchDayMode={setIsMatchDayMode}
            handleCsvRosterUpload={handleCsvRosterUpload}
            onImportRosterCsvText={importRosterCsvText}
            resetTemplateToDefault={resetTemplateToDefault}
            downloadBackupJson={downloadBackupJson}
            handleJsonBackupUpload={handleJsonBackupUpload}
            openResetConfirmModal={openResetConfirmModal}
            updateAvailable={updateAvailable}
            isCheckingUpdate={isCheckingUpdate}
            isUpdatingApp={isUpdatingApp}
            lastUpdateCheckAt={lastUpdateCheckAt}
            onCheckForUpdates={() => {
              void handleCheckForUpdates();
            }}
            onApplyUpdate={() => {
              void applyUpdate();
            }}
            onOpenJttGuide={() => setIsJttGuideOpen(true)}
            onUpdateLoggedMatch={updateLoggedMatch}
            onDeleteLoggedMatch={deleteLoggedMatch}
            onRestoreDeletedMatch={restoreDeletedMatch}
            onPermanentlyDeleteMatch={permanentlyDeleteMatch}
            onEmptyDeletedMatches={emptyDeletedMatches}
            showToast={showToast}
            onClose={() => setIsSettingsOpen(false)}
            isDarkMode={isDarkMode}
            setIsDarkMode={setIsDarkMode}
            theme={theme}
            ui={ui}
          />
        )}

        {isJttGuideOpen && (
          <JttGuideModal
            onClose={() => setIsJttGuideOpen(false)}
            activeTeam={activeTeam}
            isTeamLogged={isTeamLogged}
            onGoDetailsOrRsvp={(mode) => {
              if (canManageAdmin) {
                setCheckInSubTab(mode);
                navigateStep(1);
              } else {
                setIsMatchDayInfoOpen(true);
              }
            }}
            onGoLineup={() => navigateStep(2)}
            onGoShareOrScore={(subTab) => {
              setExportSubTab(!canManageAdmin && subTab === 'messages' ? 'scorecard' : subTab);
              navigateStep(3);
            }}
            onGoLogOrReset={() => {
              if (canManageAdmin) {
                openResetConfirmModal();
              } else {
                setExportSubTab('scorecard');
                navigateStep(3);
              }
            }}
            isDarkMode={isDarkMode}
            theme={theme}
            ui={ui}
          />
        )}

        {isMatchDayInfoOpen && (
          <MatchDayInfoSheet
            team={activeTeam}
            onClose={() => setIsMatchDayInfoOpen(false)}
            onOpenLineup={() => {
              setIsMatchDayInfoOpen(false);
              navigateStep(2);
            }}
            isDarkMode={isDarkMode}
            theme={theme}
            ui={ui}
          />
        )}

        {isRsvpPreviewOpen && activeTeam.rsvpPollId && (
          <ParentRsvpPage
            pollId={activeTeam.rsvpPollId}
            previewPoll={
              activeRsvpPoll || {
                id: activeTeam.rsvpPollId,
                ownerId: effectiveWorkspaceOwnerId || '',
                teamId: activeTeam.id,
                teamName: activeTeam.name,
                date: activeTeam.matchInfo.date,
                opponent: activeTeam.matchInfo.opponent,
                location: activeTeam.matchInfo.location,
                homeAway: activeTeam.matchInfo.homeAway,
                checkInTime: activeTeam.matchInfo.checkInTime,
                doublesTime: activeTeam.matchInfo.doublesTime,
                singlesTime: activeTeam.matchInfo.singlesTime,
                ...buildRsvpPollPlayers(activeTeam),
                isOpen: true
              }
            }
            onClosePreview={() => setIsRsvpPreviewOpen(false)}
          />
        )}
        {coCoachInviteModalState && (
          <CoCoachInviteModal
            mode={coCoachInviteModalState.mode}
            invite={coCoachInviteModalState.invite}
            userName={cloudUser?.displayName}
            userEmail={cloudUser?.email}
            isBusy={isCloudBusy}
            onSignIn={() => {
              void handleCloudSignIn();
            }}
            onSwitchAccount={() => {
              void handleSwitchAccountForInvite();
            }}
            onClaim={(inv) => {
              void handleClaimCoachInviteLink(inv);
            }}
            onAccept={(inv) => {
              void handleAcceptCoachInvite(inv);
            }}
            onDecline={(inv) => {
              void handleDeclineCoachInvite(inv);
            }}
            onClose={() => {
              if (
                coCoachInviteModalState.mode === 'wrong_account' ||
                coCoachInviteModalState.mode === 'signin' ||
                coCoachInviteModalState.mode === 'invalid_link' ||
                coCoachInviteModalState.mode === 'waiting_approval' ||
                coCoachInviteModalState.mode === 'claim'
              ) {
                clearPendingInviteLink();
              }
              setDismissedInviteModal(true);
            }}
            isDarkMode={isDarkMode}
            theme={theme}
            ui={ui}
          />
        )}
      </Suspense>

      {/* TOAST NOTIFICATION (WITH OPTIONAL UNDO) */}
      {toastMessage && (
        <div className="fixed inset-x-0 bottom-[calc(6.25rem+max(1.25rem,env(safe-area-inset-bottom)))] lg:bottom-6 phone-landscape:bottom-3 z-[60] px-4 flex justify-center pointer-events-none">
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className={`pointer-events-auto ${
              toastAction ? 'pl-4 pr-2 py-1.5 border-2' : 'px-4 py-2.5 border border-white/20'
            } rounded-full text-sm font-extrabold shadow-2xl max-w-full flex items-center gap-3`}
            style={{
              backgroundColor: theme.dark900,
              color: theme.accent400,
              ...(toastAction ? { borderColor: theme.accent400 } : {})
            }}
          >
            <span className="truncate">{toastMessage}</span>
            {toastAction && (
              <button
                type="button"
                onClick={() => {
                  const action = toastAction;
                  if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
                  setToastAction(null);
                  setToastMessage('');
                  action.onClick();
                }}
                className="min-h-[34px] px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-wide shrink-0 transition active:scale-95"
                style={{ backgroundColor: theme.accent400, color: theme.accentText }}
              >
                {toastAction.label}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
