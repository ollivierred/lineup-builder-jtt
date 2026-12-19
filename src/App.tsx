import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessGateScreen } from './components/AccessGateScreen';
import { BottomDock } from './components/BottomDock';
import { DesktopSidebar } from './components/DesktopSidebar';
import { HomeTab } from './components/HomeTab';
import { MobileHeader } from './components/MobileHeader';
import { MobileLandscapeBar } from './components/MobileLandscapeBar';
import { MobileLandscapeRail } from './components/MobileLandscapeRail';
import { NoActiveTeamsHub } from './components/NoActiveTeamsHub';
import { OfflineIndicator } from './components/PWAControls';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { ToastProvider, ToastViewport, useToast } from './contexts/ToastContext';
import { WorkspaceProvider } from './contexts/WorkspaceContext';
import { lazyWithRetry } from './utils/lazyWithRetry';

const CheckInTab = lazyWithRetry(() =>
  import('./components/CheckInTab').then((m) => ({ default: m.CheckInTab }))
);
const LineupTab = lazyWithRetry(() =>
  import('./components/LineupTab').then((m) => ({ default: m.LineupTab }))
);
const ExportTab = lazyWithRetry(() =>
  import('./components/ExportTab').then((m) => ({ default: m.ExportTab }))
);
const SettingsModal = lazyWithRetry(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const NotificationsModal = lazyWithRetry(() =>
  import('./components/NotificationsModal').then((m) => ({ default: m.NotificationsModal }))
);
const JttGuideModal = lazyWithRetry(() =>
  import('./components/JttGuide').then((m) => ({ default: m.JttGuideModal }))
);
const ParentRsvpPage = lazyWithRetry(() =>
  import('./components/ParentRsvpPage').then((m) => ({ default: m.ParentRsvpPage }))
);
const ResetWeekModal = lazyWithRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.ResetWeekModal }))
);
const ArchiveSeasonModal = lazyWithRetry(() =>
  import('./components/ArchiveSeasonModal').then((m) => ({ default: m.ArchiveSeasonModal }))
);
const SlotPickerModal = lazyWithRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.SlotPickerModal }))
);
const ScorecardCourtDrawer = lazyWithRetry(() =>
  import('./components/Modals').then((m) => ({ default: m.ScorecardCourtDrawer }))
);
const CoCoachInviteModal = lazyWithRetry(() =>
  import('./components/CoCoachInviteModal').then((m) => ({ default: m.CoCoachInviteModal }))
);
const MatchDayInfoSheet = lazyWithRetry(() =>
  import('./components/MatchDayInfoSheet').then((m) => ({ default: m.MatchDayInfoSheet }))
);
import {
  APPROVED_COACH_UIDS_KEY,
  DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE,
  DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE,
  DEFAULT_MATCHPLAY_PRESET,
  DETAILS_LOCK_KEY,
  MATCH_DAY_MODE_KEY,
  STORAGE_KEY
} from './constants';
import { useAppAccessMode } from './hooks/useAppAccessMode';
import { useAppNotifications } from './hooks/useAppNotifications';
import { useCloudSync } from './hooks/useCloudSync';
import { useCoachInvites } from './hooks/useCoachInvites';
import { useLineupMatchActions } from './hooks/useLineupMatchActions';
import { useRsvpPolls } from './hooks/useRsvpPolls';
import { useTeamLifecycleActions } from './hooks/useTeamLifecycleActions';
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
  MatchplayPreset,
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
import { buildGuestRsvpUrl, buildRsvpPollPlayers, buildRsvpUrl } from './utils/rsvpSync';
import {
  CLUB_PRACTICE_TEAM_ID,
  applyCourtScoreDrafts,
  normalizeState,
  readStorage,
  saveCourtScoreDraft,
  writeStorage
} from './utils/storage';
import {
  applyTemplateTags,
  attachRsvpLinkToMessage,
  buildClubPracticeSession,
  buildCoachTextMessage,
  computePlayerStats,
  computeScorecardTotals,
  computeSeasonRecord,
  findLoggedMatchForCurrentWeek,
  getAvailabilityCounts,
  getMergedArchivedSeasons,
  getUnassignedAvailablePlayers,
  groupPlayersByHousehold,
  isTeamInOffseason,
  isTeamInPracticeMode,
  upsertPlayersIntoClubRoster,
  type MatchLoggerInfo
} from './utils/teamHelpers';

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

function AppShell() {
  const { isDarkMode, setIsDarkMode, theme, ui } = useTheme();
  const { showToast } = useToast();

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
  const [openCourtMenuId, setOpenCourtMenuId] = useState<string | null>(null);
  const [matchplayTargetGroups, setMatchplayTargetGroups] = useState<number | null>(null);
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
  const [isArchiveSeasonModalOpen, setIsArchiveSeasonModalOpen] = useState(false);
  const [selectedArchiveTeamIds, setSelectedArchiveTeamIds] = useState<Set<string>>(() => new Set([appState.activeTeamId]));
  const [isLogTeamPickerOpen, setIsLogTeamPickerOpen] = useState(false);
  const [selectedLogTeamIds, setSelectedLogTeamIds] = useState<Set<string>>(() => new Set([appState.activeTeamId]));
  const [sessionLoggedTeamIds, setSessionLoggedTeamIds] = useState<Set<string>>(() => new Set());
  const [newTeamName, setNewTeamName] = useState('');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerGender, setNewPlayerGender] = useState('M');
  const [isJttGuideOpen, setIsJttGuideOpen] = useState(false);
  const [isMobileTeamMenuOpen, setIsMobileTeamMenuOpen] = useState(false);
  const [lastDeletedMatch, setLastDeletedMatch] = useState<{
    teamId: string;
    index: number;
    match: MatchHistoryEntry;
  } | null>(null);

  const storageWriteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quickScoreRefs = useRef<Array<HTMLInputElement | null>>([]);
  const sharedNotificationPrefsRef = useRef<NotificationPrefs>(readNotificationPrefs());
  const resetBackgroundPushRef = useRef<() => void>(() => {});
  const canManageAdminRef = useRef(true);

  const emptyFallbackTeamRef = useRef<Team>({
    id: '__empty__',
    name: 'Court Captain',
    matchInfo: {
      date: '',
      opponent: '',
      location: '',
      homeAway: 'Home',
      checkInTime: '',
      doublesTime: '',
      singlesTime: '',
      locked: false,
      lineupLocked: false
    },
    players: [],
    courts: [],
    history: []
  });

  const isPracticeMode = Boolean(appState.practiceMode);
  const hasNoActiveTeams = !isPracticeMode && appState.teams.length === 0;
  const practiceSession = useMemo(
    () =>
      appState.practiceSession ||
      buildClubPracticeSession(appState.teams, null, appState.clubRoster, appState.matchplayPreset),
    [appState.practiceSession, appState.teams, appState.clubRoster, appState.matchplayPreset]
  );
  const activeTeam = useMemo(() => {
    if (isPracticeMode) return practiceSession;
    const idx = Math.max(0, appState.teams.findIndex((t) => t.id === appState.activeTeamId));
    return appState.teams[idx] || appState.teams[0] || emptyFallbackTeamRef.current;
  }, [isPracticeMode, practiceSession, appState.teams, appState.activeTeamId]);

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
    if (!isAppUnlockedRef.current) return;
    if (storageWriteTimerRef.current) clearTimeout(storageWriteTimerRef.current);
    storageWriteTimerRef.current = setTimeout(() => {
      storageWriteTimerRef.current = null;
      if (isAppUnlockedRef.current) {
        writeStorage(STORAGE_KEY, JSON.stringify(appStateRef.current));
      }
    }, 350);
    return () => {
      if (storageWriteTimerRef.current) {
        clearTimeout(storageWriteTimerRef.current);
        storageWriteTimerRef.current = null;
      }
    };
  }, [appState]);
  useEffect(() => {
    const flushState = () => {
      if (storageWriteTimerRef.current) {
        clearTimeout(storageWriteTimerRef.current);
        storageWriteTimerRef.current = null;
      }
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
    writeStorage(MATCH_DAY_MODE_KEY, isMatchDayMode ? '1' : '0');
  }, [isMatchDayMode]);

  const updateActiveTeam = (updater: (t: Team) => Team) => {
    setAppState((prev) => {
      if (prev.practiceMode) {
        const basePractice =
          prev.practiceSession ||
          buildClubPracticeSession(prev.teams, null, prev.clubRoster, prev.matchplayPreset);
        const nextPractice = updater(basePractice);
        const nextClubRoster =
          nextPractice.players !== basePractice.players
            ? upsertPlayersIntoClubRoster(prev.clubRoster, nextPractice.players)
            : prev.clubRoster;

        let nextPreset = prev.matchplayPreset;
        const basePreset = prev.matchplayPreset || DEFAULT_MATCHPLAY_PRESET;
        const miChanged = nextPractice.matchInfo !== basePractice.matchInfo;
        const prevR3 =
          basePractice.courts.find((c) => c.timeSlot === '3rd Hr')?.roundTime?.trim() || '';
        const nextR3 =
          nextPractice.courts.find((c) => c.timeSlot === '3rd Hr')?.roundTime?.trim() || '';
        const r3Changed = Boolean(nextR3) && nextR3 !== prevR3;

        if (miChanged || r3Changed) {
          const patch: Partial<MatchplayPreset> = {};
          if (nextPractice.matchInfo.opponent !== basePractice.matchInfo.opponent && nextPractice.matchInfo.opponent.trim()) {
            patch.sessionLabel = nextPractice.matchInfo.opponent.trim().slice(0, 120);
          }
          if (nextPractice.matchInfo.location !== basePractice.matchInfo.location) {
            patch.location = nextPractice.matchInfo.location.trim().slice(0, 160);
          }
          if (nextPractice.matchInfo.startTime !== basePractice.matchInfo.startTime) {
            patch.startTime = (nextPractice.matchInfo.startTime || '').trim().slice(0, 40);
          }
          if (nextPractice.matchInfo.endTime !== basePractice.matchInfo.endTime) {
            patch.endTime = (nextPractice.matchInfo.endTime || '').trim().slice(0, 40);
          }
          if (
            nextPractice.matchInfo.roundCount !== basePractice.matchInfo.roundCount &&
            (nextPractice.matchInfo.roundCount === 1 ||
              nextPractice.matchInfo.roundCount === 2 ||
              nextPractice.matchInfo.roundCount === 3)
          ) {
            patch.roundCount = nextPractice.matchInfo.roundCount;
          }
          if (nextPractice.matchInfo.checkInTime !== basePractice.matchInfo.checkInTime) {
            patch.warmupTime = nextPractice.matchInfo.checkInTime.trim().slice(0, 40);
          }
          if (nextPractice.matchInfo.doublesTime !== basePractice.matchInfo.doublesTime && nextPractice.matchInfo.doublesTime.trim()) {
            patch.r1Time = nextPractice.matchInfo.doublesTime.trim().slice(0, 40);
          }
          if (nextPractice.matchInfo.singlesTime !== basePractice.matchInfo.singlesTime && nextPractice.matchInfo.singlesTime.trim()) {
            patch.r2Time = nextPractice.matchInfo.singlesTime.trim().slice(0, 40);
          }
          if (r3Changed) {
            patch.r3Time = nextR3.slice(0, 40);
          }
          if (Object.keys(patch).length > 0) {
            nextPreset = { ...basePreset, ...patch };
          }
        }

        return {
          ...prev,
          practiceSession: nextPractice,
          ...(nextClubRoster ? { clubRoster: nextClubRoster } : {}),
          ...(nextPreset ? { matchplayPreset: nextPreset } : {})
        };
      }
      let nextClubRoster = prev.clubRoster;
      const nextTeams = prev.teams.map((t) => {
        if (t.id !== prev.activeTeamId) return t;
        const updated = updater(t);
        if (updated.players !== t.players) {
          nextClubRoster = upsertPlayersIntoClubRoster(prev.clubRoster, updated.players, updated.name);
        }
        return updated;
      });
      return {
        ...prev,
        teams: nextTeams,
        ...(nextClubRoster ? { clubRoster: nextClubRoster } : {})
      };
    });
  };

  const updateCourtById = (courtId: string, updater: (c: Court) => Court) => {
    setAppState((prev) => {
      let updatedCourt: Court | null = null;
      let targetTeamId = prev.activeTeamId;
      let next: AppState;
      if (prev.practiceMode) {
        const basePractice =
          prev.practiceSession ||
          buildClubPracticeSession(prev.teams, null, prev.clubRoster, prev.matchplayPreset);
        targetTeamId = CLUB_PRACTICE_TEAM_ID;
        next = {
          ...prev,
          practiceSession: {
            ...basePractice,
            courts: basePractice.courts.map((c) => {
              if (c.id !== courtId) return c;
              updatedCourt = updater(c);
              return updatedCourt;
            })
          }
        };
      } else {
        next = {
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
      }
      if (updatedCourt) {
        saveCourtScoreDraft(targetTeamId, updatedCourt);
      }
      writeStorage(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const scrollPageToTop = useCallback(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, []);

  useEffect(() => {
    scrollPageToTop();
  }, [currentStep, checkInSubTab, exportSubTab, scrollPageToTop]);

  const navigateStep = useCallback(
    (step: StepId) => {
      if (!canManageAdminRef.current && step === 1) {
        setIsMatchDayInfoOpen(true);
        return;
      }
      setCurrentStep(step);
      setOpenCourtMenuId(null);
      setSwapSource(null);
      scrollPageToTop();
    },
    [scrollPageToTop]
  );

  const selectTeam = useCallback(
    (teamId: string) => {
      if (!appStateRef.current.teams.some((t) => t.id === teamId)) return;
      setAppState((prev) => ({ ...prev, activeTeamId: teamId }));
      setSessionLoggedTeamIds((prev) => {
        if (!prev.has(teamId)) {
          setSelectedLogTeamIds(new Set([teamId]));
        }
        return prev;
      });
      setOpenCourtMenuId(null);
      setSwapSource(null);
      setIsLogTeamPickerOpen(false);
      setActiveSlotPicker(null);
      setActiveScorecardCourtId(null);
      setPendingDeletePlayerId(null);
    },
    []
  );

  const copyPlainText = useCallback(
    async (text: string, label = 'Text') => {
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
    },
    [showToast]
  );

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
      setMatchplayTargetGroups(null);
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

  const exitMatchDayMode = useCallback(() => {
    setIsMatchDayMode(false);
    showToast('Switched back to Head Coach view');
  }, [showToast]);

  useEffect(() => {
    if (!canManageAdmin) {
      if (currentStep === 1) setCurrentStep(0);
      if (exportSubTab === 'messages') setExportSubTab('scorecard');
      if (isSettingsOpen && !canAccessSettingsTab(settingsTab, false)) {
        setSettingsTab('hub');
      }
    }
  }, [canManageAdmin, currentStep, exportSubTab, isSettingsOpen, settingsTab]);

  const openSettingsModal = useCallback(
    (tab: SettingsTab = 'hub') => {
      if (!canAccessSettingsTab(tab, canManageAdmin)) {
        showToast('Head Coach only');
        return;
      }
      setSettingsTab(tab);
      setPendingDeletePlayerId(null);
      setPendingDeleteTeamId(null);
      setSettingsFileError('');
      setIsSettingsOpen(true);
    },
    [canManageAdmin, showToast]
  );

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
    activeGuestRsvpResponses,
    isRsvpBusy,
    isRsvpPreviewOpen,
    setIsRsvpPreviewOpen,
    rsvpActivity,
    setRsvpActivity,
    handleCreateRsvpLink,
    handleToggleRsvpOpen,
    flushPendingRsvpMetaSync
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
    openSettingsModal,
    setCheckInSubTab,
    setCurrentStep
  });

  const currentLogger: MatchLoggerInfo | undefined = cloudUser?.uid
    ? {
        uid: cloudUser.uid,
        name:
          (cloudUser.displayName || '').trim() ||
          (cloudUser.email ? cloudUser.email.split('@')[0] : '') ||
          'Coach'
      }
    : undefined;

  const loggedMatchByTeamId = useMemo(() => {
    const map: Record<string, MatchHistoryEntry> = {};
    appState.teams.forEach((team) => {
      const matched = findLoggedMatchForCurrentWeek(team);
      if (matched) map[team.id] = matched;
    });
    return map;
  }, [appState.teams]);

  const effectiveLoggedTeamIds = useMemo(
    () => new Set<string>([...sessionLoggedTeamIds, ...Object.keys(loggedMatchByTeamId)]),
    [sessionLoggedTeamIds, loggedMatchByTeamId]
  );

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
    totalNotificationCount,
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
    sessionLoggedTeamIds: effectiveLoggedTeamIds,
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
      isArchiveSeasonModalOpen ||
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
    isArchiveSeasonModalOpen,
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

  useEffect(() => {
    setIsMobileTeamMenuOpen(false);
  }, [currentStep, activeTeam.id, isPracticeMode]);

  const {
    deleteTeam,
    openResetConfirmModal,
    toggleResetTeamSelection,
    confirmFullReset,
    openArchiveSeasonModal,
    toggleArchiveTeamSelection,
    confirmArchiveSeason,
    startNewSeason,
    togglePracticeMode,
    syncPracticePoolFromRosters,
    updateMatchplayPreset,
    applyMatchplayPresetToSession,
    createArchivedSeason,
    updateArchivedSeason,
    deleteArchivedSeason
  } = useTeamLifecycleActions({
    appState,
    setAppState,
    activeTeam,
    canManageAdmin,
    cloudUser,
    currentLogger,
    sessionLoggedTeamIds,
    effectiveLoggedTeamIds,
    setSessionLoggedTeamIds,
    selectedResetTeamIds,
    setSelectedResetTeamIds,
    setIsResetModalOpen,
    selectedArchiveTeamIds,
    setSelectedArchiveTeamIds,
    setIsArchiveSeasonModalOpen,
    setSelectedLogTeamIds,
    setIsLogTeamPickerOpen,
    setActiveSlotPicker,
    setActiveScorecardCourtId,
    setOpenCourtMenuId,
    setSwapSource,
    setPendingDeletePlayerId,
    setCheckInSubTab,
    navigateStep,
    showToast
  });

  const {
    addScheduledMatches,
    updateScheduledMatch,
    removeScheduledMatch,
    loadScheduledMatch,
    isActiveDetailsLocked,
    isActiveLineupLocked,
    toggleDetailsLock,
    toggleLineupLock,
    lockDetailsNow,
    lockForMessaging,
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
    applyPracticePools,
    clearPracticeLineup,
    addCourt,
    configureCourts,
    moveCourtTimeSlot,
    toggleCourtDefault,
    removeCourt,
    handleQuickScoreInput,
    clearPracticeScores,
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
    sessionLoggedTeamIds: effectiveLoggedTeamIds,
    setSessionLoggedTeamIds,
    loggedMatchByTeamId,
    currentLogger,
    selectedLogTeamIds,
    setIsLogTeamPickerOpen,
    setLastDeletedMatch,
    quickScoreRefs,
    activeRsvpResponses,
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
  const { inCount, pendingCount, outCount } = useMemo(
    () => getAvailabilityCounts(activeTeam),
    [activeTeam]
  );
  const seasonRecord = useMemo(() => computeSeasonRecord(activeTeam), [activeTeam]);
  const { filledSlots, openSlots, doublesCourts, singlesCourts } = useMemo(() => {
    const activeNonDefaulted = activeTeam.courts.filter((c) => !c.isDefaulted);
    const total = activeNonDefaulted.reduce((sum, c) => sum + c.slots.length, 0);
    const filled = activeNonDefaulted.reduce((sum, c) => sum + c.slots.filter(Boolean).length, 0);
    return {
      filledSlots: filled,
      openSlots: Math.max(0, total - filled),
      doublesCourts: activeTeam.courts.filter((c) => c.type !== 'Singles'),
      singlesCourts: activeTeam.courts.filter((c) => c.type === 'Singles')
    };
  }, [activeTeam.courts]);
  const { ourGames, oppGames, hasAnyScore } = useMemo(
    () => computeScorecardTotals(activeTeam),
    [activeTeam]
  );
  const activeLoggedMatch = loggedMatchByTeamId[activeTeam.id] || null;
  const isTeamLogged = effectiveLoggedTeamIds.has(activeTeam.id);
  const playerStats = useMemo(() => computePlayerStats(activeTeam), [activeTeam]);
  const subs = useMemo(() => getUnassignedAvailablePlayers(activeTeam), [activeTeam]);

  const activeCourtDrawer = activeScorecardCourtId
    ? activeTeam.courts.find((c) => c.id === activeScorecardCourtId) || null
    : null;
  const activeSlotCourt = activeSlotPicker
    ? activeTeam.courts.find((c) => c.id === activeSlotPicker.courtId) || null
    : null;

  const hasActiveMatchPassed = hasMatchTimePassed(m, currentNow);

  const isPracticeTeam = isTeamInPracticeMode(activeTeam);
  let homeNudge: HomeNudge | null = null;
  if (!isTeamInOffseason(activeTeam)) {
    if (canManageAdmin && pendingCount > 0) {
      homeNudge = {
        text: `${pendingCount} player${pendingCount === 1 ? '' : 's'} still marked ? — send follow-up.`,
        action: 'Check-In',
        step: 1,
        checkInTab: 'messages'
      };
    } else if (openSlots > 0) {
      homeNudge = {
        text: isPracticeTeam
          ? `${openSlots} practice spot${openSlots === 1 ? '' : 's'} open — open Lineup to build groups.`
          : `${openSlots} lineup spot${openSlots === 1 ? '' : 's'} still open for this match.`,
        action: isPracticeTeam ? 'Build Rounds' : 'Fill Spots',
        step: 2
      };
    } else if (
      !isPracticeTeam &&
      hasActiveMatchPassed &&
      (m.homeAway || 'Home') === 'Away' &&
      filledSlots > 0 &&
      !isTeamLogged
    ) {
      homeNudge = {
        text: 'Away lineup ready — log players to History.',
        action: 'Log Lineup',
        step: 3,
        logNow: true
      };
    } else if (!isPracticeTeam && hasActiveMatchPassed && hasAnyScore && !isTeamLogged) {
      homeNudge = {
        text: `Match scored (${ourGames}-${oppGames}) — ready to log.`,
        action: 'Log Match',
        step: 3,
        logNow: true
      };
    }
  }

  const activeMatchplayPreset = appState.matchplayPreset || DEFAULT_MATCHPLAY_PRESET;
  const activeCheckInTemplate = isPracticeMode
    ? checkInTextMode === 'followup'
      ? activeMatchplayPreset.followupTemplate || DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE
      : activeMatchplayPreset.availabilityTemplate || DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE
    : checkInTextMode === 'followup'
      ? appState.templates.followup
      : appState.templates.availability;
  const isActiveRsvpOpen = Boolean(activeTeam.rsvpPollId) && activeRsvpPoll?.isOpen !== false;
  const previewRsvpPlaceholder = isActiveRsvpOpen && activeTeam.rsvpPollId ? '[Personal RSVP Link]' : '';
  const activeCheckInMessage = attachRsvpLinkToMessage(
    applyTemplateTags(activeCheckInTemplate, activeTeam, previewRsvpPlaceholder),
    activeCheckInTemplate,
    previewRsvpPlaceholder
  );
  const lineupTextMessage = applyTemplateTags(appState.templates.lineup, activeTeam);
  const coachTextMessage = buildCoachTextMessage(activeTeam);

  const workspaceContextValue = useMemo(
    () => ({
      teams: appState.teams,
      activeTeam,
      isPracticeMode,
      isWorkspaceOwner,
      canManageAdmin,
      selectTeam,
      togglePracticeMode,
      navigateStep,
      openSettingsModal
    }),
    [
      appState.teams,
      activeTeam,
      isPracticeMode,
      isWorkspaceOwner,
      canManageAdmin,
      selectTeam,
      togglePracticeMode,
      navigateStep,
      openSettingsModal
    ]
  );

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
        <ToastViewport compact />
      </>
    );
  }

  return (
    <WorkspaceProvider value={workspaceContextValue}>
    <div
      className="min-h-screen flex flex-col font-sans transition-colors"
      style={{ backgroundColor: isDarkMode ? '#070D17' : theme.bg, color: isDarkMode ? '#F1F5F9' : '#0F172A' }}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2.5 focus:rounded-xl focus:font-extrabold focus:text-sm focus:shadow-2xl focus:outline-none focus:ring-2 focus:ring-offset-2 focus:bg-brand-navy focus:text-brand-lime focus:ring-brand-lime"
      >
        Skip to main content
      </a>
      <h1 className="sr-only">Court Captain</h1>

      {/* DESKTOP LEFT SIDEBAR & MOBILE LANDSCAPE RAIL NAVIGATION */}
      <DesktopSidebar
        teams={appState.teams}
        activeTeam={activeTeam}
        currentStep={currentStep}
        navigateStep={navigateStep}
        selectTeam={selectTeam}
        sessionLoggedTeamIds={effectiveLoggedTeamIds}
        loggedMatchByTeamId={loggedMatchByTeamId}
        currentUserUid={cloudUser?.uid}
        isWorkspaceOwner={canManageAdmin}
        isPracticeMode={isPracticeMode}
        onTogglePracticeMode={togglePracticeMode}
        isMatchDayPreview={isMatchDayPreview}
        onExitMatchDayMode={exitMatchDayMode}
        hasUnreadNotificationDot={hasUnreadNotificationDot}
        notificationsCount={totalNotificationCount}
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

      {/* STICKY TOP HEADER & WORKSPACE / TEAM SWITCHER BAR (PORTRAIT MOBILE / TABLET) */}
      <MobileHeader
        teams={appState.teams}
        activeTeam={activeTeam}
        practiceSession={appState.practiceSession}
        matchplayPreset={appState.matchplayPreset}
        isPracticeMode={isPracticeMode}
        canManageAdmin={canManageAdmin}
        isMatchDayPreview={isMatchDayPreview}
        isMobileTeamMenuOpen={isMobileTeamMenuOpen}
        setIsMobileTeamMenuOpen={setIsMobileTeamMenuOpen}
        effectiveLoggedTeamIds={effectiveLoggedTeamIds}
        hasUnreadNotificationDot={hasUnreadNotificationDot}
        totalNotificationCount={totalNotificationCount}
        selectTeam={selectTeam}
        togglePracticeMode={togglePracticeMode}
        exitMatchDayMode={exitMatchDayMode}
        openNotificationsModal={openNotificationsModal}
        openSettingsModal={openSettingsModal}
        isDarkMode={isDarkMode}
        theme={theme}
      />

      {/* MAIN CONTENT VIEWPORT */}
      <div className="flex-1 flex flex-col min-w-0 phone-landscape:pl-[calc(4rem+env(safe-area-inset-left))] lg:pl-56 xl:pl-64">
        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 flex flex-col w-full mx-auto outline-none pt-3.5 md:pt-5 lg:pt-0 phone-landscape:pt-1.5 ${
            hasNoActiveTeams
              ? 'pb-[calc(1.75rem+max(1rem,env(safe-area-inset-bottom)))]'
              : 'pb-[calc(6.75rem+max(1.25rem,env(safe-area-inset-bottom)))]'
          } lg:pb-0 phone-landscape:pb-3 px-3.5 md:px-6 lg:px-0 phone-landscape:pl-3 phone-landscape:pr-[max(0.75rem,env(safe-area-inset-right))] max-w-lg md:max-w-3xl lg:max-w-none phone-landscape:max-w-none`}
        >
          {/* SLIM IN-FLOW TOP CONTEXT BAR FOR MOBILE LANDSCAPE (scrolls naturally, full-size controls) */}
          <MobileLandscapeBar
            teams={appState.teams}
            activeTeam={activeTeam}
            currentStep={currentStep}
            isPracticeMode={isPracticeMode}
            canManageAdmin={canManageAdmin}
            isMatchDayPreview={isMatchDayPreview}
            effectiveLoggedTeamIds={effectiveLoggedTeamIds}
            hasUnreadNotificationDot={hasUnreadNotificationDot}
            totalNotificationCount={totalNotificationCount}
            selectTeam={selectTeam}
            togglePracticeMode={togglePracticeMode}
            exitMatchDayMode={exitMatchDayMode}
            openNotificationsModal={openNotificationsModal}
            openSettingsModal={openSettingsModal}
            isDarkMode={isDarkMode}
            theme={theme}
          />

          <OfflineIndicator isDarkMode={isDarkMode} edgeToEdgeDesktop />
            {hasNoActiveTeams ? (
              <NoActiveTeamsHub
                archivedSeasons={getMergedArchivedSeasons(appState.archivedSeasons)}
                isWorkspaceOwner={canManageAdmin}
                onAddTeam={() => openSettingsModal('teams')}
                onOpenPracticeMode={() => togglePracticeMode(true)}
                onCopyRecap={copyPlainText}
                onCreateArchivedSeason={createArchivedSeason}
                onUpdateArchivedSeason={updateArchivedSeason}
                onDeleteArchivedSeason={deleteArchivedSeason}
                showToast={showToast}
                isDarkMode={isDarkMode}
                theme={theme}
                ui={ui}
              />
            ) : (
              <>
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
                sessionLoggedTeamIds={effectiveLoggedTeamIds}
                loggedMatchByTeamId={loggedMatchByTeamId}
                currentUserUid={cloudUser?.uid}
                doublesCourts={doublesCourts}
                singlesCourts={singlesCourts}
                subs={subs}
                homeNudge={homeNudge}
                openResetConfirmModal={openResetConfirmModal}
                openArchiveSeasonModal={openArchiveSeasonModal}
                onStartNewSeason={startNewSeason}
                isPracticeMode={isPracticeMode}
                onTogglePracticeMode={togglePracticeMode}
                openPastSeasons={() => {
                  setExportSubTab('history');
                  navigateStep(3);
                }}
                workspaceArchivedSeasons={appState.archivedSeasons || []}
                logActiveTeamFromScorecard={logActiveTeamFromScorecard}
                navigateStep={navigateStep}
                setCheckInSubTab={setCheckInSubTab}
                setCheckInTextMode={setCheckInTextMode}
                setExportSubTab={setExportSubTab}
                setExportMessageMode={setExportMessageMode}
                onOpenCourtSlotPicker={(courtId, slotIdx) => {
                  if (isActiveLineupLocked) {
                    showToast('Lineup is locked — tap Edit on the Lineup tab');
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
                  teamCount={isPracticeMode ? 1 : appState.teams.length}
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
                  onLockDetails={lockDetailsNow}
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
                  rsvpResponseCount={
                    isPracticeMode
                      ? new Set([
                          ...activeRsvpResponses.map((r) => r.playerId),
                          ...activeGuestRsvpResponses.map((g) => g.guestId)
                        ]).size
                      : activeRsvpResponses.length
                  }
                  isRsvpBusy={isRsvpBusy}
                  onCreateRsvpLink={() => {
                    void handleCreateRsvpLink();
                  }}
                  onToggleRsvpOpen={() => {
                    void handleToggleRsvpOpen();
                  }}
                  onPrepareRsvpSend={flushPendingRsvpMetaSync}
                  onPreviewRsvp={() => setIsRsvpPreviewOpen(true)}
                  getPlayerRsvpUrl={(playerIdOrIds: string | string[]) =>
                    activeTeam.rsvpPollId ? buildRsvpUrl(activeTeam.rsvpPollId, playerIdOrIds) : ''
                  }
                  guestRsvpUrl={
                    isPracticeMode && activeTeam.rsvpPollId
                      ? buildGuestRsvpUrl(activeTeam.rsvpPollId)
                      : ''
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
                  inCount={inCount}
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
                  applyPracticePools={applyPracticePools}
                  clearPracticeLineup={() => {
                    clearPracticeLineup();
                    setMatchplayTargetGroups(null);
                  }}
                  matchplayPreset={appState.matchplayPreset || DEFAULT_MATCHPLAY_PRESET}
                  matchplayTargetGroups={matchplayTargetGroups}
                  onChangeMatchplayTargetGroups={setMatchplayTargetGroups}
                  onUpdateMatchplayPreset={updateMatchplayPreset}
                  onUpdateRoundCount={(count) => updateMatchInfo('roundCount', count)}
                  onOpenCheckIn={() => {
                    setCheckInSubTab('players');
                    setCurrentStep(1);
                  }}
                  onOpenMatchday={() => {
                    setExportSubTab(canManageAdmin ? 'messages' : 'scorecard');
                    setCurrentStep(3);
                  }}
                  isWorkspaceOwner={canManageAdmin}
                  addCourt={addCourt}
                  configureCourts={configureCourts}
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
                  teams={isPracticeMode ? [activeTeam] : appState.teams}
                  updateActiveTeam={updateActiveTeam}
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
                  onOpenArchiveSeason={openArchiveSeasonModal}
                  onCreateArchivedSeason={createArchivedSeason}
                  onUpdateArchivedSeason={updateArchivedSeason}
                  onDeleteArchivedSeason={deleteArchivedSeason}
                  workspaceArchivedSeasons={appState.archivedSeasons || []}
                  lineupTextMessage={lineupTextMessage}
                  lineupTemplate={appState.templates.lineup}
                  matchplayPreset={appState.matchplayPreset || DEFAULT_MATCHPLAY_PRESET}
                  onUpdateMatchplayPreset={updateMatchplayPreset}
                  coachTextMessage={coachTextMessage}
                  coachContacts={appState.coachContacts || []}
                  onAddCoachContact={addCoachContact}
                  onUpdateCoachContact={updateCoachContact}
                  onDeleteCoachContact={deleteCoachContact}
                  copyPlainText={copyPlainText}
                  setSettingsTemplateTab={setSettingsTemplateTab}
                  openSettingsModal={openSettingsModal}
                  isTeamLogged={isTeamLogged}
                  activeLoggedMatch={activeLoggedMatch}
                  loggedMatchByTeamId={loggedMatchByTeamId}
                  currentUserUid={cloudUser?.uid}
                  logActiveTeamFromScorecard={logActiveTeamFromScorecard}
                  clearPracticeScores={clearPracticeScores}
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
                  onLockForMessaging={lockForMessaging}
                  isWorkspaceOwner={canManageAdmin}
                  showToast={showToast}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  ui={ui}
                />
              )}
            </Suspense>
              </>
            )}
        </main>
      </div>

      {/* FIXED BOTTOM NAVIGATION DOCK */}
      {!hasNoActiveTeams && (
        <BottomDock
          currentStep={currentStep}
          navigateStep={navigateStep}
          isWorkspaceOwner={canManageAdmin}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}

      {/* MODALS & DRAWERS (LAZY-LOADED ON DEMAND) */}
      <Suspense fallback={null}>
        {isResetModalOpen && (
          <ResetWeekModal
            teams={isPracticeMode ? [activeTeam] : appState.teams}
            selectedResetTeamIds={selectedResetTeamIds}
            setSelectedResetTeamIds={setSelectedResetTeamIds}
            toggleResetTeamSelection={toggleResetTeamSelection}
            sessionLoggedTeamIds={effectiveLoggedTeamIds}
            loggedMatchByTeamId={loggedMatchByTeamId}
            currentUserUid={cloudUser?.uid}
            confirmFullReset={confirmFullReset}
            onClose={() => setIsResetModalOpen(false)}
            isDarkMode={isDarkMode}
            theme={theme}
            ui={ui}
          />
        )}

        {isArchiveSeasonModalOpen && (
          <ArchiveSeasonModal
            teams={appState.teams}
            selectedTeamIds={selectedArchiveTeamIds}
            setSelectedTeamIds={setSelectedArchiveTeamIds}
            toggleTeamSelection={toggleArchiveTeamSelection}
            sessionLoggedTeamIds={effectiveLoggedTeamIds}
            loggedMatchByTeamId={loggedMatchByTeamId}
            currentUserUid={cloudUser?.uid}
            onConfirmArchive={confirmArchiveSeason}
            onClose={() => setIsArchiveSeasonModalOpen(false)}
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
            onStartSwap={
              !isActiveLineupLocked && activeTeam.courts.length > 0
                ? () => {
                    setSwapSource(activeSlotPicker);
                    setActiveSlotPicker(null);
                  }
                : undefined
            }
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
            nowMs={currentNow.getTime()}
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
            openArchiveSeasonModal={openArchiveSeasonModal}
            onCopyRecap={copyPlainText}
            onCreateArchivedSeason={createArchivedSeason}
            onUpdateArchivedSeason={updateArchivedSeason}
            onDeleteArchivedSeason={deleteArchivedSeason}
            isPracticeMode={isPracticeMode}
            onTogglePracticeMode={togglePracticeMode}
            onSyncPracticePool={syncPracticePoolFromRosters}
            onUpdateMatchplayPreset={updateMatchplayPreset}
            onApplyMatchplayPresetToSession={applyMatchplayPresetToSession}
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
            previewHouseholds={groupPlayersByHousehold(activeTeam.players).map((group) => ({
              id: group.id,
              label:
                group.players.length > 1
                  ? `${group.displayName} (${group.players.length} siblings)`
                  : group.displayName,
              playerIds: group.players.map((p) => p.id)
            }))}
            previewPoll={{
              id: activeTeam.rsvpPollId,
              ownerId: effectiveWorkspaceOwnerId || activeRsvpPoll?.ownerId || '',
              teamId: activeTeam.id,
              teamName: activeTeam.name,
              date: activeTeam.matchInfo.date,
              opponent: activeTeam.matchInfo.opponent,
              location: activeTeam.matchInfo.location,
              homeAway: activeTeam.matchInfo.homeAway,
              checkInTime: activeTeam.matchInfo.checkInTime,
              doublesTime: activeTeam.matchInfo.doublesTime,
              singlesTime: activeTeam.matchInfo.singlesTime,
              ...(activeTeam.matchInfo.startTime !== undefined
                ? { startTime: activeTeam.matchInfo.startTime }
                : {}),
              ...(activeTeam.matchInfo.endTime !== undefined
                ? { endTime: activeTeam.matchInfo.endTime }
                : {}),
              ...(activeTeam.matchInfo.roundCount !== undefined
                ? { roundCount: activeTeam.matchInfo.roundCount }
                : {}),
              ...buildRsvpPollPlayers(activeTeam),
              isOpen: activeRsvpPoll ? activeRsvpPoll.isOpen : true
            }}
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
      <ToastViewport />
    </div>
    </WorkspaceProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AppShell />
      </ToastProvider>
    </ThemeProvider>
  );
}
