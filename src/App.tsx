import { Suspense, useEffect, useRef, useState } from 'react';
import { AccessGateScreen } from './components/AccessGateScreen';
import type { ArchiveSeasonOptions } from './components/ArchiveSeasonModal';
import { BottomDock } from './components/BottomDock';
import { CheckInTab } from './components/CheckInTab';
import { DesktopSidebar } from './components/DesktopSidebar';
import { ExportTab } from './components/ExportTab';
import { HomeTab } from './components/HomeTab';
import { Bell, Check, ChevronDown, Settings, TennisBall, X } from './components/Icons';
import { LineupTab } from './components/LineupTab';
import { MobileLandscapeRail } from './components/MobileLandscapeRail';
import type { WrapUpWeekOptions } from './components/Modals';
import { NoActiveTeamsHub } from './components/NoActiveTeamsHub';
import { OfflineIndicator } from './components/PWAControls';
import { TeamSwitcherBar } from './components/TeamSwitcherBar';
import { lazyWithRetry } from './utils/lazyWithRetry';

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
  DARK_MODE_KEY,
  DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE,
  DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE,
  DEFAULT_MATCHPLAY_PRESET,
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
  ArchivedSeason,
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
import {
  buildRsvpPollPlayers,
  buildRsvpUrl,
  setRsvpPollOpenState
} from './utils/rsvpSync';
import { applyScheduledMatchToInfo } from './utils/scheduleHelpers';
import {
  CLUB_PRACTICE_TEAM_ID,
  MAX_WORKSPACE_ARCHIVED_SEASONS,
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
  buildArchivedSeason,
  buildClubPracticeSession,
  buildCoachTextMessage,
  buildMatchHistoryEntry,
  computePlayerStats,
  computeScorecardTotals,
  computeSeasonRecord,
  createEmptyArchivedSeason,
  findLoggedMatchForCurrentWeek,
  getAvailabilityCounts,
  getDefaultSeasonLabel,
  getMergedArchivedSeasons,
  recomputeArchivedSeason,
  getTeamCoverageMetrics,
  getUnassignedAvailablePlayers,
  isTeamInOffseason,
  isTeamInPracticeMode,
  teamHasLoggableActivity,
  upsertPlayersIntoClubRoster,
  type MatchLoggerInfo
} from './utils/teamHelpers';
import { getUiStyles } from './utils/uiHelpers';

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
  const [isArchiveSeasonModalOpen, setIsArchiveSeasonModalOpen] = useState(false);
  const [selectedArchiveTeamIds, setSelectedArchiveTeamIds] = useState<Set<string>>(() => new Set([appState.activeTeamId]));
  const [isLogTeamPickerOpen, setIsLogTeamPickerOpen] = useState(false);
  const [selectedLogTeamIds, setSelectedLogTeamIds] = useState<Set<string>>(() => new Set([appState.activeTeamId]));
  const [sessionLoggedTeamIds, setSessionLoggedTeamIds] = useState<Set<string>>(() => new Set());
  const [newTeamName, setNewTeamName] = useState('');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerGender, setNewPlayerGender] = useState('M');
  const [toastMessage, setToastMessage] = useState('');
  const [toastAction, setToastAction] = useState<ToastAction | null>(null);
  const [isJttGuideOpen, setIsJttGuideOpen] = useState(false);
  const [isMobileTeamMenuOpen, setIsMobileTeamMenuOpen] = useState(false);
  const [lastDeletedMatch, setLastDeletedMatch] = useState<{
    teamId: string;
    index: number;
    match: MatchHistoryEntry;
  } | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quickScoreRefs = useRef<Array<HTMLInputElement | null>>([]);
  const sharedNotificationPrefsRef = useRef<NotificationPrefs>(readNotificationPrefs());
  const resetBackgroundPushRef = useRef<() => void>(() => {});
  const canManageAdminRef = useRef(true);

  const theme = THEME;
  const ui = getUiStyles(isDarkMode, theme);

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
  const practiceSession =
    appState.practiceSession ||
    buildClubPracticeSession(appState.teams, null, appState.clubRoster, appState.matchplayPreset);
  const activeTeamIdx = Math.max(
    0,
    appState.teams.findIndex((t) => t.id === appState.activeTeamId)
  );
  const activeTeam = isPracticeMode
    ? practiceSession
    : appState.teams[activeTeamIdx] || appState.teams[0] || emptyFallbackTeamRef.current;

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

  const currentLogger: MatchLoggerInfo | undefined = cloudUser?.uid
    ? {
        uid: cloudUser.uid,
        name:
          (cloudUser.displayName || '').trim() ||
          (cloudUser.email ? cloudUser.email.split('@')[0] : '') ||
          'Coach'
      }
    : undefined;

  const loggedMatchByTeamId: Record<string, MatchHistoryEntry> = {};
  appState.teams.forEach((team) => {
    const matched = findLoggedMatchForCurrentWeek(team);
    if (matched) loggedMatchByTeamId[team.id] = matched;
  });

  const effectiveLoggedTeamIds = new Set<string>([
    ...sessionLoggedTeamIds,
    ...Object.keys(loggedMatchByTeamId)
  ]);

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

  const deleteTeam = (teamId: string) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const target = appState.teams.find((tm) => tm.id === teamId);
    if (!target) return;

    const previousTeams = appState.teams.map((t) => ({ ...t }));
    const previousActiveTeamId = appState.activeTeamId;
    const previousWorkspaceArchives = (appState.archivedSeasons || []).map((a) => ({ ...a }));
    const previousLoggedIds = new Set(sessionLoggedTeamIds);

    const willAutoArchive =
      target.history.length > 0 ||
      (!effectiveLoggedTeamIds.has(target.id) && teamHasLoggableActivity(target));
    const archivedAt = new Date().toISOString();

    setAppState((prev) => {
      const removedTeam = prev.teams.find((tm) => tm.id === teamId);
      const remaining = prev.teams.filter((tm) => tm.id !== teamId);

      // Auto-archive active season matches/activity if the team had played matches
      const autoArchived =
        removedTeam &&
        (removedTeam.history.length > 0 ||
          (!effectiveLoggedTeamIds.has(removedTeam.id) && teamHasLoggableActivity(removedTeam)))
          ? [
              buildArchivedSeason(
                removedTeam,
                getDefaultSeasonLabel(new Date(archivedAt)),
                !effectiveLoggedTeamIds.has(removedTeam.id) && teamHasLoggableActivity(removedTeam)
                  ? buildMatchHistoryEntry(removedTeam, currentLogger)
                  : null,
                archivedAt
              )
            ]
          : [];

      // Carry forward any legacy team-level archived seasons before removing the team
      const legacyArchives = (removedTeam?.archivedSeasons || []).map((legacy) => ({
        ...legacy,
        teamId: legacy.teamId || removedTeam?.id,
        teamName: legacy.teamName || removedTeam?.name
      }));
      const seenIds = new Set<string>();
      const mergedArchives = [...autoArchived, ...(prev.archivedSeasons || []), ...legacyArchives]
        .filter((s) => {
          if (!s?.id || seenIds.has(s.id)) return false;
          seenIds.add(s.id);
          return true;
        })
        .slice(0, MAX_WORKSPACE_ARCHIVED_SEASONS);

      return {
        ...prev,
        teams: remaining,
        activeTeamId: prev.activeTeamId === teamId ? remaining[0]?.id || '' : prev.activeTeamId,
        ...(mergedArchives.length > 0 ? { archivedSeasons: mergedArchives } : {})
      };
    });

    if (cloudUser && cloudUser.emailVerified && target.rsvpPollId) {
      void setRsvpPollOpenState(target.rsvpPollId, false, cloudUser.uid).catch(() => {});
    }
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
    setSelectedArchiveTeamIds((prev) => {
      const next = new Set(prev);
      next.delete(teamId);
      return next;
    });
    setSelectedLogTeamIds((prev) => {
      const next = new Set(prev);
      next.delete(teamId);
      return next;
    });
    setActiveSlotPicker(null);
    setActiveScorecardCourtId(null);
    setOpenCourtMenuId(null);
    setSwapSource(null);

    showToast(
      willAutoArchive ? `Archived & removed "${target.name}"` : `Deleted "${target.name}"`,
      {
        label: 'Undo',
        onClick: () => {
          setAppState((prev) => ({
            ...prev,
            teams: previousTeams,
            activeTeamId: previousActiveTeamId,
            ...(previousWorkspaceArchives.length > 0
              ? { archivedSeasons: previousWorkspaceArchives }
              : { archivedSeasons: [] })
          }));
          setSessionLoggedTeamIds(previousLoggedIds);
          showToast(`Restored "${target.name}"`);
        }
      }
    );
  };

  useEffect(() => {
    setIsMobileTeamMenuOpen(false);
  }, [currentStep, activeTeam.id, isPracticeMode]);

  useEffect(() => {
    if (!isMobileTeamMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMobileTeamMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobileTeamMenuOpen]);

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
    if (appState.practiceMode) {
      const currentPractice =
        appState.practiceSession ||
        buildClubPracticeSession(appState.teams, null, appState.clubRoster, appState.matchplayPreset);
      const previousPracticeSnapshot = {
        courts: currentPractice.courts.map((c) => ({
          ...c,
          slots: [...c.slots],
          oppNames: [...(c.oppNames || [])]
        })),
        players: currentPractice.players.map((p) => ({ ...p })),
        matchInfo: { ...currentPractice.matchInfo },
        rsvpPollId: currentPractice.rsvpPollId
      };
      const pollToClose = currentPractice.rsvpPollId || null;

      setAppState((prev) => {
        const basePractice =
          prev.practiceSession ||
          buildClubPracticeSession(prev.teams, null, prev.clubRoster, prev.matchplayPreset);
        const preset = prev.matchplayPreset || DEFAULT_MATCHPLAY_PRESET;
        const { rsvpPollId: _clearedPoll, ...restPractice } = basePractice;
        void _clearedPoll;
        return {
          ...prev,
          practiceSession: {
            ...restPractice,
            courts: createDefaultCourts(true),
            players: basePractice.players.map((p) => {
              const { availabilityWindow: _w, rsvpNote: _n, rsvpUpdatedAtMs: _ts, practicePool: _pp, ...basePlayer } = p;
              void _w;
              void _n;
              void _ts;
              void _pp;
              return { ...basePlayer, status: 'pending', available: false };
            }),
            matchInfo: {
              ...basePractice.matchInfo,
              opponent: preset.sessionLabel || '',
              location: preset.location || '',
              homeAway: 'Home' as const,
              date: '',
              checkInTime: preset.warmupTime ?? '3:00 PM',
              doublesTime: preset.r1Time || '3:30 PM',
              singlesTime: preset.r2Time || '4:00 PM',
              locked: false,
              lineupLocked: false
            }
          }
        };
      });

      if (cloudUser && cloudUser.emailVerified && pollToClose) {
        void setRsvpPollOpenState(pollToClose, false, cloudUser.uid).catch(() => {});
      }
      clearTeamScoreDrafts(new Set([CLUB_PRACTICE_TEAM_ID]));
      setIsResetModalOpen(false);

      showToast('Reset Matchplay for next session (saved defaults applied)', {
        label: 'Undo',
        onClick: () => {
          setAppState((prev) => {
            const basePractice =
              prev.practiceSession ||
              buildClubPracticeSession(prev.teams, null, prev.clubRoster, prev.matchplayPreset);
            return {
              ...prev,
              practiceSession: {
                ...basePractice,
                courts: previousPracticeSnapshot.courts,
                players: previousPracticeSnapshot.players,
                matchInfo: previousPracticeSnapshot.matchInfo,
                ...(previousPracticeSnapshot.rsvpPollId
                  ? { rsvpPollId: previousPracticeSnapshot.rsvpPollId }
                  : {})
              }
            };
          });
          showToast('Matchplay reset undone');
        }
      });
      return;
    }

    const ids = new Set(selectedResetTeamIds.size > 0 ? selectedResetTeamIds : [activeTeam.id]);
    const targetTeams = appState.teams.filter((t) => ids.has(t.id));
    const pollsToClose = targetTeams
      .filter((t) => Boolean(t.rsvpPollId))
      .map((t) => t.rsvpPollId as string);

    const teamCanLog = (team: Team): boolean => {
      if (effectiveLoggedTeamIds.has(team.id)) return false;
      return teamHasLoggableActivity(team);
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
            ? [buildMatchHistoryEntry(t, currentLogger), ...t.history]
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
    const allPractice = targetTeams.length > 0 && targetTeams.every((t) => isTeamInPracticeMode(t));
    const toastMessage =
      summaryParts.length > 1
        ? `${summaryParts[0].charAt(0).toUpperCase()}${summaryParts[0].slice(1)} & ${summaryParts.slice(1).join(', ')}`
        : allPractice
          ? `Reset ${teamLabel} for next practice`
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

  const openArchiveSeasonModal = () => {
    if (!canManageAdmin) return showToast('Head Coach only');
    if (appState.teams.length === 0) return;
    setSelectedArchiveTeamIds(new Set(appState.teams.map((t) => t.id)));
    setIsArchiveSeasonModalOpen(true);
  };

  const toggleArchiveTeamSelection = (teamId: string) => {
    setSelectedArchiveTeamIds((prev) => {
      const next = new Set(prev);
      if (next.has(teamId)) {
        if (next.size > 1) next.delete(teamId);
      } else {
        next.add(teamId);
      }
      return next;
    });
  };

  const confirmArchiveSeason = (options: ArchiveSeasonOptions) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const ids = new Set(selectedArchiveTeamIds.size > 0 ? selectedArchiveTeamIds : [activeTeam.id]);
    const targetTeams = appState.teams.filter((t) => ids.has(t.id));
    if (targetTeams.length === 0) return;

    const pollsToClose = targetTeams
      .filter((t) => Boolean(t.rsvpPollId))
      .map((t) => t.rsvpPollId as string);

    const previousTeams = appState.teams.map((t) => ({
      ...t,
      courts: t.courts.map((c) => ({ ...c, slots: [...c.slots], oppNames: [...(c.oppNames || [])] })),
      players: t.players.map((p) => ({ ...p })),
      matchInfo: { ...t.matchInfo },
      history: t.history.map((h) => ({ ...h })),
      deletedHistory: (t.deletedHistory || []).map((d) => ({ ...d })),
      schedule: (t.schedule || []).map((s) => ({ ...s })),
      ...(t.archivedSeasons ? { archivedSeasons: t.archivedSeasons.map((a) => ({ ...a })) } : {})
    }));
    const previousActiveTeamId = appState.activeTeamId;
    const previousWorkspaceArchives = (appState.archivedSeasons || []).map((a) => ({ ...a }));
    const previousLoggedIds = new Set(sessionLoggedTeamIds);
    const archivedAt = new Date().toISOString();

    setAppState((prev) => {
      const newlyArchived: typeof previousWorkspaceArchives = [];
      const carriedLegacyArchives: typeof previousWorkspaceArchives = [];

      prev.teams.forEach((t) => {
        if (!ids.has(t.id)) return;
        const shouldLogExtra =
          options.logUnloggedBeforeArchive &&
          !effectiveLoggedTeamIds.has(t.id) &&
          teamHasLoggableActivity(t);
        const extraEntry = shouldLogExtra ? buildMatchHistoryEntry(t, currentLogger) : null;
        const archived = buildArchivedSeason(t, options.seasonLabel, extraEntry, archivedAt);
        newlyArchived.push(archived);

        // Preserve any pre-existing team-level archives before removing the team
        (t.archivedSeasons || []).forEach((legacy) => {
          carriedLegacyArchives.push({
            ...legacy,
            teamId: legacy.teamId || t.id,
            teamName: legacy.teamName || t.name
          });
        });
      });

      const seenIds = new Set<string>();
      const mergedWorkspaceArchives = [
        ...newlyArchived,
        ...(prev.archivedSeasons || []),
        ...carriedLegacyArchives
      ]
        .filter((s) => {
          if (!s?.id || seenIds.has(s.id)) return false;
          seenIds.add(s.id);
          return true;
        })
        .slice(0, MAX_WORKSPACE_ARCHIVED_SEASONS);

      // Preserve all archived teams' players & parent contacts in the shared Club Roster
      let preservedClubRoster = prev.clubRoster;
      prev.teams.forEach((t) => {
        if (ids.has(t.id)) {
          preservedClubRoster = upsertPlayersIntoClubRoster(preservedClubRoster, t.players, t.name);
        }
      });

      const remainingTeams = prev.teams.filter((t) => !ids.has(t.id));
      const nextActiveTeamId = remainingTeams.some((t) => t.id === prev.activeTeamId)
        ? prev.activeTeamId
        : remainingTeams[0]?.id || '';

      return {
        ...prev,
        teams: remainingTeams,
        activeTeamId: nextActiveTeamId,
        archivedSeasons: mergedWorkspaceArchives,
        ...(preservedClubRoster ? { clubRoster: preservedClubRoster } : {})
      };
    });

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
    setIsArchiveSeasonModalOpen(false);
    setActiveSlotPicker(null);
    setActiveScorecardCourtId(null);
    setOpenCourtMenuId(null);
    setSwapSource(null);

    const msg =
      ids.size === 1
        ? `Archived "${options.seasonLabel}" & removed team`
        : `Archived "${options.seasonLabel}" & removed ${ids.size} teams`;

    showToast(msg, {
      label: 'Undo',
      onClick: () => {
        setAppState((prev) => ({
          ...prev,
          teams: previousTeams,
          activeTeamId: previousActiveTeamId,
          ...(previousWorkspaceArchives.length > 0
            ? { archivedSeasons: previousWorkspaceArchives }
            : { archivedSeasons: [] })
        }));
        setSessionLoggedTeamIds(previousLoggedIds);
        showToast('Season archive undone — teams restored');
      }
    });
  };

  const startNewSeason = (teamId: string) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    setAppState((prev) => ({
      ...prev,
      activeTeamId: teamId,
      teams: prev.teams.map((t) => {
        if (t.id !== teamId) return t;
        const { seasonStatus: _cleared, ...rest } = t;
        void _cleared;
        return rest;
      })
    }));
    setCheckInSubTab('details');
    navigateStep(1);
    showToast('New season started — add your first match');
  };

  const togglePracticeMode = (enable: boolean) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    setOpenCourtMenuId(null);
    setSwapSource(null);
    setIsLogTeamPickerOpen(false);
    setActiveSlotPicker(null);
    setActiveScorecardCourtId(null);
    setPendingDeletePlayerId(null);

    setAppState((prev) => {
      if (enable) {
        return {
          ...prev,
          practiceMode: true,
          practiceSession: buildClubPracticeSession(
            prev.teams,
            prev.practiceSession,
            prev.clubRoster,
            prev.matchplayPreset
          )
        };
      }
      return {
        ...prev,
        practiceMode: false
      };
    });

    if (enable) {
      showToast('Switched to Matchplay — shared club roster active');
    } else {
      showToast('Switched to JTT');
    }
  };

  const syncPracticePoolFromRosters = () => {
    if (!canManageAdmin) return showToast('Head Coach only');
    setAppState((prev) => ({
      ...prev,
      practiceSession: buildClubPracticeSession(
        prev.teams,
        prev.practiceSession,
        prev.clubRoster,
        prev.matchplayPreset
      )
    }));
    showToast('Synced Matchplay roster from Club Roster & JTT teams');
  };

  const updateMatchplayPreset = (patch: Partial<MatchplayPreset>) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    setAppState((prev) => ({
      ...prev,
      matchplayPreset: {
        ...(prev.matchplayPreset || DEFAULT_MATCHPLAY_PRESET),
        ...patch
      }
    }));
  };

  const applyMatchplayPresetToSession = (presetOverride?: MatchplayPreset) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    setAppState((prev) => {
      const preset = presetOverride || prev.matchplayPreset || DEFAULT_MATCHPLAY_PRESET;
      const basePractice =
        prev.practiceSession ||
        buildClubPracticeSession(prev.teams, null, prev.clubRoster, preset);
      return {
        ...prev,
        matchplayPreset: preset,
        practiceSession: {
          ...basePractice,
          matchInfo: {
            ...basePractice.matchInfo,
            opponent: preset.sessionLabel,
            location: preset.location,
            startTime: preset.startTime || '3:00 PM',
            endTime: preset.endTime || '5:00 PM',
            roundCount:
              preset.roundCount === 1 || preset.roundCount === 2 || preset.roundCount === 3
                ? preset.roundCount
                : 3,
            checkInTime: preset.warmupTime,
            doublesTime: preset.r1Time,
            singlesTime: preset.r2Time
          },
          courts: basePractice.courts.map((c) => {
            if (c.timeSlot === '1st Hr') return { ...c, roundTime: preset.r1Time };
            if (c.timeSlot === '2nd Hr') return { ...c, roundTime: preset.r2Time };
            if (c.timeSlot === '3rd Hr') return { ...c, roundTime: preset.r3Time };
            return c;
          })
        }
      };
    });
    showToast('Applied Matchplay preset to current session');
  };

  const createArchivedSeason = (teamName: string, label: string): ArchivedSeason | null => {
    if (!canManageAdmin) {
      showToast('Head Coach only');
      return null;
    }
    const created = createEmptyArchivedSeason(teamName, label);
    setAppState((prev) => ({
      ...prev,
      archivedSeasons: [created, ...(prev.archivedSeasons || [])].slice(
        0,
        MAX_WORKSPACE_ARCHIVED_SEASONS
      )
    }));
    showToast(`Added "${created.teamName}" to Past Seasons`);
    return created;
  };

  const updateArchivedSeason = (updated: ArchivedSeason) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const normalized = recomputeArchivedSeason(updated);
    setAppState((prev) => {
      const existingWs = prev.archivedSeasons || [];
      const foundInWs = existingWs.some((s) => s.id === normalized.id);
      const nextWorkspaceArchives = foundInWs
        ? existingWs.map((s) => (s.id === normalized.id ? normalized : s))
        : [normalized, ...existingWs].slice(0, MAX_WORKSPACE_ARCHIVED_SEASONS);
      const nextTeams = prev.teams.map((t) => {
        if (!t.archivedSeasons?.some((s) => s.id === normalized.id)) return t;
        return {
          ...t,
          archivedSeasons: t.archivedSeasons.map((s) => (s.id === normalized.id ? normalized : s))
        };
      });
      return {
        ...prev,
        teams: nextTeams,
        archivedSeasons: nextWorkspaceArchives
      };
    });
  };

  const deleteArchivedSeason = (seasonId: string) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const removed =
      (appState.archivedSeasons || []).find((s) => s.id === seasonId) ||
      (activeTeam.archivedSeasons || []).find((s) => s.id === seasonId);
    setAppState((prev) => {
      const nextWorkspaceArchives = (prev.archivedSeasons || []).filter((s) => s.id !== seasonId);
      const nextTeams = prev.teams.map((t) => {
        if (!t.archivedSeasons?.some((s) => s.id === seasonId)) return t;
        const nextTeamArchives = t.archivedSeasons.filter((s) => s.id !== seasonId);
        const { archivedSeasons: _old, ...rest } = t;
        void _old;
        return nextTeamArchives.length > 0 ? { ...rest, archivedSeasons: nextTeamArchives } : rest;
      });
      const { archivedSeasons: _oldWs, ...restState } = prev;
      void _oldWs;
      return {
        ...restState,
        teams: nextTeams,
        ...(nextWorkspaceArchives.length > 0 ? { archivedSeasons: nextWorkspaceArchives } : {})
      };
    });
    showToast(removed ? `Deleted "${removed.label}" archive` : 'Archived season deleted');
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
  const activeLoggedMatch = loggedMatchByTeamId[activeTeam.id] || null;
  const isTeamLogged = effectiveLoggedTeamIds.has(activeTeam.id);
  const playerStats = computePlayerStats(activeTeam);
  const subs = getUnassignedAvailablePlayers(activeTeam);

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
      <header className="lg:hidden phone-landscape:hidden sticky top-0 z-40">
        {isMobileTeamMenuOpen && (canManageAdmin || (!isPracticeMode && appState.teams.length > 1)) && (
          <div
            aria-hidden="true"
            onClick={() => setIsMobileTeamMenuOpen(false)}
            className="fixed inset-0 bg-slate-950/30 backdrop-blur-[1.5px] z-30"
          />
        )}
        <div
          className={`relative z-40 border-b backdrop-blur-md pt-[env(safe-area-inset-top)] transition-colors ${
            isDarkMode
              ? 'bg-[#0B192C]/95 border-slate-800/90 text-white'
              : 'bg-white/95 border-slate-200/80 text-slate-900'
          }`}
        >
          <div className="max-w-lg md:max-w-3xl lg:max-w-6xl mx-auto px-3.5 md:px-6 h-14 flex items-center justify-between gap-2.5">
            <h1 className="sr-only">Court Captain</h1>
            <div className="flex-1 min-w-0 flex items-center gap-2">
              {canManageAdmin || (!isPracticeMode && appState.teams.length > 1) ? (
                <button
                  type="button"
                  onClick={() => setIsMobileTeamMenuOpen((open) => !open)}
                  aria-haspopup="menu"
                  aria-expanded={isMobileTeamMenuOpen}
                  aria-label={
                    isPracticeMode
                      ? 'Switch workspace or team (currently Matchplay)'
                      : `Switch workspace or team (currently ${appState.teams.length > 0 ? activeTeam.name : 'JTT'})`
                  }
                  className={`min-h-[44px] -ml-1 pl-1 pr-2.5 py-1 rounded-full flex items-center gap-2 min-w-0 max-w-full transition active:scale-[0.98] ${
                    isMobileTeamMenuOpen
                      ? isDarkMode
                        ? 'bg-white/12'
                        : 'bg-slate-100'
                      : isDarkMode
                        ? 'hover:bg-white/8'
                        : 'hover:bg-slate-100/80'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-2xs"
                    style={{ backgroundColor: theme.dark900, color: theme.accent400 }}
                  >
                    <TennisBall className="w-[18px] h-[18px]" />
                  </span>
                  {isPracticeMode && (
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isDarkMode ? 'bg-teal-400' : 'bg-teal-600'
                      }`}
                    />
                  )}
                  <span className="text-[15px] font-extrabold tracking-tight truncate">
                    {isPracticeMode
                      ? 'Matchplay'
                      : appState.teams.length > 0
                        ? activeTeam.name
                        : 'JTT'}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform ${
                      isDarkMode ? 'text-slate-300' : 'text-slate-500'
                    } ${isMobileTeamMenuOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              ) : (
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-2xs"
                    style={{ backgroundColor: theme.dark900, color: theme.accent400 }}
                  >
                    <TennisBall className="w-[18px] h-[18px]" />
                  </span>
                  {isPracticeMode && (
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isDarkMode ? 'bg-teal-400' : 'bg-teal-600'
                      }`}
                    />
                  )}
                  <span className="text-[15px] font-extrabold tracking-tight truncate">
                    {isPracticeMode ? 'Matchplay' : activeTeam.name}
                  </span>
                </div>
              )}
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
                  totalNotificationCount > 0
                    ? `Notifications (${totalNotificationCount} active)`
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

          {isMobileTeamMenuOpen && (canManageAdmin || (!isPracticeMode && appState.teams.length > 1)) && (
            <div className="max-w-lg md:max-w-3xl mx-auto px-3.5 md:px-6 pb-3 pt-1">
              <div
                role="menu"
                aria-label="Switch workspace or team"
                className={`rounded-2xl border shadow-xl p-1.5 space-y-1 max-h-[60vh] overflow-y-auto ${
                  isDarkMode
                    ? 'bg-[#0F1B2E] border-slate-700/80 text-white'
                    : 'bg-white border-slate-200/90 text-slate-900'
                }`}
              >
                {canManageAdmin && (
                  <div
                    className={`px-3 pt-1 pb-0.5 text-[10px] font-extrabold uppercase tracking-[0.14em] ${
                      isDarkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    JTT Teams
                  </div>
                )}

                {appState.teams.length > 0 ? (
                  appState.teams.map((team) => {
                    const isActive = !isPracticeMode && team.id === activeTeam.id;
                    const tm = getTeamCoverageMetrics(team);
                    const isOff = isTeamInOffseason(team);
                    const isLogged = !isOff && effectiveLoggedTeamIds.has(team.id);
                    const statusLabel = isOff
                      ? 'Off-Season'
                      : isLogged
                        ? 'Logged'
                        : tm.isShortPlayers
                          ? `Short ${Math.max(1, tm.playableMinPlayers - tm.inCount)}`
                          : tm.pendingCount > 0
                            ? `${tm.pendingCount} ?`
                            : tm.isPlayable && tm.totalMatches > 0 && tm.filledMatches === tm.totalMatches
                              ? 'Ready'
                              : `${tm.filledMatches}/${tm.totalMatches}`;
                    const statusClass = isOff
                      ? isDarkMode
                        ? 'text-sky-300'
                        : 'text-sky-700'
                      : isLogged
                        ? isDarkMode
                          ? 'text-emerald-400'
                          : 'text-emerald-700'
                        : tm.isShortPlayers
                          ? isDarkMode
                            ? 'text-rose-400'
                            : 'text-rose-600'
                          : tm.pendingCount > 0
                            ? isDarkMode
                              ? 'text-amber-300'
                              : 'text-amber-700'
                            : tm.isPlayable && tm.totalMatches > 0 && tm.filledMatches === tm.totalMatches
                              ? isDarkMode
                                ? 'text-emerald-400'
                                : 'text-emerald-700'
                              : isDarkMode
                                ? 'text-slate-400'
                                : 'text-slate-500';
                    const dateMeta = team.matchInfo.date?.trim();
                    const subtitle = isOff
                      ? `Off-Season · ${team.players.length} players`
                      : dateMeta
                        ? `${dateMeta} · ${tm.inCount} IN`
                        : `${tm.inCount} IN`;

                    return (
                      <button
                        key={team.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isActive}
                        onClick={() => {
                          if (isPracticeMode) togglePracticeMode(false);
                          selectTeam(team.id);
                          setIsMobileTeamMenuOpen(false);
                        }}
                        className={`w-full min-h-[48px] px-3 py-2 rounded-xl flex items-center gap-3 text-left transition active:scale-[0.99] ${
                          isActive
                            ? isDarkMode
                              ? 'bg-[#172740] ring-1 ring-slate-700/80'
                              : 'bg-slate-100/90 ring-1 ring-slate-200/90'
                            : isDarkMode
                              ? 'hover:bg-white/5'
                              : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-extrabold tracking-tight truncate">
                            {team.name}
                          </div>
                          <div
                            className={`text-[11px] font-semibold truncate tabular-nums mt-0.5 ${
                              isDarkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            {subtitle}
                          </div>
                        </div>
                        <div className="shrink-0 flex items-center gap-2">
                          <span className={`text-[11px] font-extrabold tabular-nums ${statusClass}`}>
                            {statusLabel}
                          </span>
                          {isActive && (
                            <Check
                              className="w-4 h-4 shrink-0"
                              style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                            />
                          )}
                        </div>
                      </button>
                    );
                  })
                ) : (
                  canManageAdmin && (
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={!isPracticeMode}
                      onClick={() => {
                        if (isPracticeMode) togglePracticeMode(false);
                        setIsMobileTeamMenuOpen(false);
                      }}
                      className={`w-full min-h-[48px] px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition active:scale-[0.99] ${
                        !isPracticeMode
                          ? isDarkMode
                            ? 'bg-[#172740] ring-1 ring-slate-700/80'
                            : 'bg-slate-100/90 ring-1 ring-slate-200/90'
                          : isDarkMode
                            ? 'hover:bg-white/5'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold tracking-tight">JTT Home</div>
                        <div
                          className={`text-[11px] font-semibold truncate mt-0.5 ${
                            isDarkMode ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          No active season teams
                        </div>
                      </div>
                      {!isPracticeMode && (
                        <Check
                          className="w-4 h-4 shrink-0"
                          style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                        />
                      )}
                    </button>
                  )
                )}

                {canManageAdmin && (
                  <>
                    <div
                      className={`my-1 border-t ${
                        isDarkMode ? 'border-slate-800' : 'border-slate-200/80'
                      }`}
                    />
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={isPracticeMode}
                      onClick={() => {
                        if (!isPracticeMode) togglePracticeMode(true);
                        setIsMobileTeamMenuOpen(false);
                      }}
                      className={`w-full min-h-[48px] px-3 py-2 rounded-xl flex items-center gap-3 text-left transition active:scale-[0.99] ${
                        isPracticeMode
                          ? isDarkMode
                            ? 'bg-teal-500/12 ring-1 ring-teal-400/35'
                            : 'bg-teal-50 ring-1 ring-teal-200'
                          : isDarkMode
                            ? 'hover:bg-white/5'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isDarkMode ? 'bg-teal-400' : 'bg-teal-600'
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-extrabold tracking-tight truncate">
                          Matchplay
                        </div>
                        <div
                          className={`text-[11px] font-semibold truncate tabular-nums mt-0.5 ${
                            isDarkMode ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {[
                            appState.practiceSession?.matchInfo?.opponent?.trim() ||
                              appState.matchplayPreset?.sessionLabel?.trim() ||
                              'Club Matchplay',
                            appState.practiceSession?.matchInfo?.date?.trim()
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                      {isPracticeMode && (
                        <Check
                          className={`w-4 h-4 shrink-0 ${
                            isDarkMode ? 'text-teal-300' : 'text-teal-700'
                          }`}
                        />
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* MAIN CONTENT VIEWPORT */}
      <div className="flex-1 flex flex-col min-w-0 phone-landscape:pl-[calc(4rem+env(safe-area-inset-left))] lg:pl-56 xl:pl-64">
        <main
          className={`flex-1 flex flex-col w-full mx-auto pt-3.5 md:pt-5 lg:pt-0 phone-landscape:pt-1.5 ${
            hasNoActiveTeams
              ? 'pb-[calc(1.75rem+max(1rem,env(safe-area-inset-bottom)))]'
              : 'pb-[calc(6.75rem+max(1.25rem,env(safe-area-inset-bottom)))]'
          } lg:pb-0 phone-landscape:pb-3 px-3.5 md:px-6 lg:px-0 phone-landscape:pl-3 phone-landscape:pr-[max(0.75rem,env(safe-area-inset-right))] max-w-lg md:max-w-3xl lg:max-w-none phone-landscape:max-w-none`}
        >
          {/* SLIM IN-FLOW TOP CONTEXT BAR FOR MOBILE LANDSCAPE (scrolls naturally, full-size controls) */}
          <div className="hidden phone-landscape:flex items-center justify-between gap-2 mb-2 min-h-[34px] shrink-0">
            <div className="flex-1 min-w-0 flex items-center gap-2">
              {!isPracticeMode && currentStep !== 0 && appState.teams.length > 1 ? (
                <TeamSwitcherBar
                  teams={appState.teams}
                  activeTeamId={activeTeam.id}
                  selectTeam={selectTeam}
                  sessionLoggedTeamIds={effectiveLoggedTeamIds}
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
                  {isPracticeMode && (
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isDarkMode ? 'bg-teal-400' : 'bg-teal-600'
                      }`}
                    />
                  )}
                  <span
                    className={`text-xs font-extrabold tracking-tight truncate ${
                      isDarkMode ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    {isPracticeMode ? 'Matchplay' : activeTeam.name}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {canManageAdmin && (
                <div
                  role="group"
                  aria-label="Workspace mode"
                  className={`inline-flex items-center p-0.5 rounded-full border ${
                    isDarkMode
                      ? 'bg-[#0F1B2E] border-slate-800'
                      : 'bg-white border-slate-200/90'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={!isPracticeMode}
                    onClick={() => {
                      if (isPracticeMode) togglePracticeMode(false);
                    }}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-extrabold transition ${
                      !isPracticeMode
                        ? isDarkMode
                          ? 'bg-slate-700 text-white'
                          : 'bg-slate-900 text-white'
                        : isDarkMode
                          ? 'text-slate-400 hover:text-white'
                          : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    JTT
                  </button>
                  <button
                    type="button"
                    aria-pressed={isPracticeMode}
                    onClick={() => {
                      if (!isPracticeMode) togglePracticeMode(true);
                    }}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-extrabold transition ${
                      isPracticeMode
                        ? isDarkMode
                          ? 'bg-teal-500/25 text-teal-200'
                          : 'bg-teal-600 text-white'
                        : isDarkMode
                          ? 'text-slate-400 hover:text-white'
                          : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    Matchplay
                  </button>
                </div>
              )}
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
                  totalNotificationCount > 0
                    ? `Notifications (${totalNotificationCount} active)`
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
                  clearPracticeLineup={clearPracticeLineup}
                  matchplayPreset={appState.matchplayPreset || DEFAULT_MATCHPLAY_PRESET}
                  onUpdateMatchplayPreset={updateMatchplayPreset}
                  onUpdateRoundCount={(count) => updateMatchInfo('roundCount', count)}
                  onOpenCheckIn={() => {
                    setCheckInSubTab('players');
                    setCurrentStep(1);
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
