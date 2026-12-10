import type { User } from 'firebase/auth';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, MouseEvent as ReactMouseEvent, TouchEvent } from 'react';
import { BottomDock } from './components/BottomDock';
import { CheckInTab } from './components/CheckInTab';
import { DesktopSidebar } from './components/DesktopSidebar';
import { ExportTab } from './components/ExportTab';
import { HomeTab } from './components/HomeTab';
import { Bell, HelpCircle, Lock, Settings, TennisBall } from './components/Icons';
import { LineupTab } from './components/LineupTab';
import { MobileLandscapeRail } from './components/MobileLandscapeRail';
import type { WrapUpWeekOptions } from './components/Modals';
import type { AppNotification } from './components/NotificationsModal';
import { OfflineIndicator } from './components/PWAControls';
import { TeamSwitcherBar } from './components/TeamSwitcherBar';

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
import type { CoCoachInviteModalMode } from './components/CoCoachInviteModal';
const CoCoachInviteModal = lazy(() =>
  import('./components/CoCoachInviteModal').then((m) => ({ default: m.CoCoachInviteModal }))
);
import {
  ACTIVE_WORKSPACE_KEY,
  DARK_MODE_KEY,
  DEFAULT_AVAILABILITY_TEMPLATE,
  DEFAULT_FOLLOWUP_TEMPLATE,
  DEFAULT_LINEUP_TEMPLATE,
  DETAILS_LOCK_KEY,
  STORAGE_KEY,
  THEME,
  VIEW_ONLY_KEY
} from './constants';
import { useAppUpdate } from './hooks/useAppUpdate';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type {
  AppState,
  CheckInSubTab,
  CheckInTextMode,
  CoachContact,
  Court,
  CourtType,
  ExportMessageMode,
  ExportSubTab,
  HomeNudge,
  MatchHistoryEntry,
  MatchInfo,
  PlayerStatus,
  RsvpPoll,
  RsvpResponse,
  ScheduledMatch,
  SettingsTab,
  SlotRef,
  StepId,
  Team,
  TemplateKey,
  TimeSlot
} from './types';
import type { CoachInviteRecord } from './utils/cloudSync';
import {
  buildRsvpActivityItem,
  getDaysUntilMatch,
  getNotificationSupportInfo,
  hasMatchTimePassed,
  hasSentUrgentReminderToday,
  markUrgentReminderSentToday,
  readNotificationPrefs,
  readRsvpActivity,
  requestBrowserNotificationPermission,
  sendLocalPushNotification,
  writeNotificationPrefs,
  writeRsvpActivity,
  type NotificationPrefs,
  type NotificationSupportInfo,
  type RsvpActivityItem
} from './utils/notifications';
import {
  applyPhonesToPlayer,
  findMatchingContact,
  parseRosterCsv
} from './utils/phoneDirectory';
import {
  buildCoachInviteUrl,
  buildRsvpPollPlayers,
  buildRsvpUrl,
  createRsvpPoll,
  extractCoachInviteIdFromUrl,
  setRsvpPollOpenState,
  subscribeToRsvpPollAndResponses,
  syncRsvpPollMetadata
} from './utils/rsvpSync';
import { applyScheduledMatchToInfo } from './utils/scheduleHelpers';
import {
  MAX_SCHEDULE,
  applyCourtScoreDrafts,
  clearAllScoreDrafts,
  clearTeamScoreDrafts,
  createCourt,
  createDefaultCourts,
  normalizeState,
  pruneDeletedHistory,
  readStorage,
  saveCourtScoreDraft,
  uid,
  writeStorage
} from './utils/storage';
import {
  computeStateSignature,
  computeTeamSignature,
  computeWorkspaceMetaSignature,
  normalizeEmail
} from './utils/syncSignatures';
import {
  applyTemplateTags,
  attachRsvpLinkToMessage,
  buildAutoFilledCourts,
  buildCoachTextMessage,
  buildMatchHistoryEntry,
  buildSmsHref,
  computePlayerStats,
  computeScorecardTotals,
  computeSeasonRecord,
  formatPhoneInput,
  getAvailabilityCounts,
  getPlayerPhones,
  getTeamCoverageMetrics,
  getUnassignedAvailablePlayers
} from './utils/teamHelpers';
import { getUiStyles } from './utils/uiHelpers';

let firebasePromise: Promise<typeof import('./firebase')> | null = null;
const loadFirebase = () => {
  if (!firebasePromise) {
    firebasePromise = import('./firebase').catch((err) => {
      firebasePromise = null;
      throw err;
    });
  }
  return firebasePromise;
};

let cloudSyncPromise: Promise<typeof import('./utils/cloudSync')> | null = null;
const loadCloudSync = () => {
  if (!cloudSyncPromise) {
    cloudSyncPromise = import('./utils/cloudSync').catch((err) => {
      cloudSyncPromise = null;
      throw err;
    });
  }
  return cloudSyncPromise;
};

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

let pushMessagingPromise: Promise<typeof import('./utils/pushMessaging')> | null = null;
const loadPushMessaging = () => {
  if (!pushMessagingPromise) {
    pushMessagingPromise = import('./utils/pushMessaging').catch((err) => {
      pushMessagingPromise = null;
      throw err;
    });
  }
  return pushMessagingPromise;
};

interface HeaderSwipeState {
  x: number;
  y: number;
  lastDx: number;
  locked: 'x' | 'y' | null;
}

interface ToastAction {
  label: string;
  onClick: () => void;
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
  const [isViewOnlyMode, setIsViewOnlyMode] = useState<boolean>(() => readStorage<string>(VIEW_ONLY_KEY, '0') === '1');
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
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isCloudBusy, setIsCloudBusy] = useState(false);
  const [fatalCloudError, setFatalCloudError] = useState<Error | null>(null);
  const [activeWorkspaceOwnerId, setActiveWorkspaceOwnerId] = useState<string | null>(
    () => readStorage<string>(ACTIVE_WORKSPACE_KEY, '') || null
  );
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
  const [activeRsvpPoll, setActiveRsvpPoll] = useState<RsvpPoll | null>(null);
  const [activeRsvpResponses, setActiveRsvpResponses] = useState<RsvpResponse[]>([]);
  const [isRsvpBusy, setIsRsvpBusy] = useState(false);
  const [isRsvpPreviewOpen, setIsRsvpPreviewOpen] = useState(false);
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
  const cloudReadyRef = useRef(false);
  const workspaceExistsRef = useRef(false);
  const cloudTeamIdsRef = useRef<Set<string>>(new Set());
  const editorEmailsRef = useRef<string[]>([]);
  const lastWorkspaceSigRef = useRef<string>('');
  const lastTeamSigsRef = useRef<Map<string, string>>(new Map());
  const cloudSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPushingToCloudRef = useRef(false);
  const pendingPushAfterFlightRef = useRef(false);
  const forceImmediatePushRef = useRef(false);
  const prevOutgoingStatusesRef = useRef<Map<string, string>>(new Map());
  const outgoingInitializedRef = useRef(false);
  const prevIncomingStatusesRef = useRef<Map<string, string>>(new Map());
  const incomingInitializedRef = useRef(false);
  const lastRsvpMetaSigRef = useRef<string>('');
  const rsvpMetaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const theme = THEME;
  const ui = getUiStyles(isDarkMode, theme);

  const activeTeamIdx = Math.max(
    0,
    appState.teams.findIndex((t) => t.id === appState.activeTeamId)
  );
  const activeTeam = appState.teams[activeTeamIdx] || appState.teams[0];

  const appStateRef = useRef<AppState>(appState);
  appStateRef.current = appState;

  useEffect(() => writeStorage(STORAGE_KEY, JSON.stringify(appState)), [appState]);
  useEffect(() => {
    const flushState = () => {
      writeStorage(STORAGE_KEY, JSON.stringify(appStateRef.current));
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
    writeStorage(VIEW_ONLY_KEY, isViewOnlyMode ? '1' : '0');
    if (isViewOnlyMode) {
      setSwapSource(null);
      setActiveSlotPicker(null);
      setActiveScorecardCourtId(null);
    }
  }, [isViewOnlyMode]);

  const isOnline = useOnlineStatus();
  const {
    updateAvailable,
    isChecking: isCheckingUpdate,
    isUpdating: isUpdatingApp,
    lastCheckedAt: lastUpdateCheckAt,
    checkForUpdates,
    applyUpdate
  } = useAppUpdate();
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [seenNotificationIds, setSeenNotificationIds] = useState<Set<string>>(() => new Set());
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>(() =>
    readNotificationPrefs()
  );
  const [notificationSupport, setNotificationSupport] = useState<NotificationSupportInfo>(() =>
    getNotificationSupportInfo()
  );
  const [isBackgroundPushReady, setIsBackgroundPushReady] = useState(false);
  const [rsvpActivity, setRsvpActivity] = useState<RsvpActivityItem[]>(() => readRsvpActivity());
  const notificationPrefsRef = useRef<NotificationPrefs>(notificationPrefs);
  notificationPrefsRef.current = notificationPrefs;
  const rsvpActivityRef = useRef<RsvpActivityItem[]>(rsvpActivity);
  rsvpActivityRef.current = rsvpActivity;
  const wasOfflineRef = useRef(false);
  const wasUpdateAvailableRef = useRef(false);

  useEffect(() => {
    writeNotificationPrefs(notificationPrefs);
  }, [notificationPrefs]);

  useEffect(() => {
    writeRsvpActivity(rsvpActivity);
  }, [rsvpActivity]);

  useEffect(() => {
    const syncSupport = () => setNotificationSupport(getNotificationSupportInfo());
    window.addEventListener('focus', syncSupport);
    document.addEventListener('visibilitychange', syncSupport);
    return () => {
      window.removeEventListener('focus', syncSupport);
      document.removeEventListener('visibilitychange', syncSupport);
    };
  }, []);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
    } else {
      setSeenNotificationIds((prev) => {
        if (!prev.has('offline-mode')) return prev;
        const next = new Set(prev);
        next.delete('offline-mode');
        return next;
      });
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        setToastAction(null);
        setToastMessage('Back online — syncing changes');
        toastTimerRef.current = setTimeout(() => setToastMessage(''), 2800);
      }
    }
  }, [isOnline]);

  useEffect(() => {
    if (updateAvailable && !wasUpdateAvailableRef.current) {
      wasUpdateAvailableRef.current = true;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToastMessage('New app update ready');
      setToastAction({
        label: 'Update',
        onClick: () => {
          void applyUpdate();
        }
      });
      toastTimerRef.current = setTimeout(() => {
        setToastMessage('');
        setToastAction(null);
      }, 8000);
    }
  }, [updateAvailable, applyUpdate]);

  const [clockTickMs, setClockTickMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const refreshClock = () => setClockTickMs(Date.now());
    const intervalId = window.setInterval(refreshClock, 60_000);
    window.addEventListener('focus', refreshClock);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refreshClock();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshClock);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const currentNow = new Date(clockTickMs);

  const teamNotificationStats = appState.teams.map((t) => {
    const cov = getTeamCoverageMetrics(t);
    const tScoreTotals = computeScorecardTotals(t);
    const matchHasPassed = hasMatchTimePassed(t.matchInfo, currentNow);
    const isAwayReady =
      (t.matchInfo.homeAway || 'Home') === 'Away' && cov.totalSlots > 0 && cov.filledSlots === cov.totalSlots;
    const isUnlogged =
      matchHasPassed && !sessionLoggedTeamIds.has(t.id) && (tScoreTotals.hasAnyScore || isAwayReady);
    const isShortPlayers = cov.isRosterShortPotential;
    const missingPhoneCount = t.players.filter(
      (p) => p.status !== 'out' && getPlayerPhones(p).length === 0
    ).length;

    return {
      team: t,
      inCount: cov.inCount,
      pendingCount: cov.pendingCount,
      totalSlots: cov.totalSlots,
      playableMinPlayers: cov.playableMinPlayers,
      filledSlots: cov.filledSlots,
      openSlots: cov.openSlots,
      isUnlogged,
      isShortPlayers,
      missingPhoneCount
    };
  });

  const unloggedTeamStats = teamNotificationStats.filter((s) => s.isUnlogged);
  const shortfallTeamStats = teamNotificationStats.filter((s) => s.isShortPlayers);
  const openSpotTeamStats = teamNotificationStats.filter(
    (s) => s.openSlots > 0 && (s.inCount > 0 || s.filledSlots > 0) && !s.isShortPlayers
  );
  const pendingCheckInTeamStats = teamNotificationStats.filter((s) => s.pendingCount > 0);
  const missingPhoneTeamStats = teamNotificationStats.filter((s) => s.missingPhoneCount > 0);

  const activeIncomingInvites = incomingInvites.filter((inv) => inv.status !== 'declined');
  const pendingIncomingInvites = activeIncomingInvites.filter((inv) => inv.status === 'pending');
  const requestedOutgoingInvites = outgoingInvites.filter((inv) => inv.status === 'requested');

  useEffect(() => {
    setSeenNotificationIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      if (requestedOutgoingInvites.length === 0 && next.has('co-coach-approvals')) {
        next.delete('co-coach-approvals');
        changed = true;
      }
      if (pendingIncomingInvites.length === 0 && next.has('co-coach-invites')) {
        next.delete('co-coach-invites');
        changed = true;
      }
      if (unloggedTeamStats.length === 0 && next.has('unlogged-matches')) {
        next.delete('unlogged-matches');
        changed = true;
      }
      if (shortfallTeamStats.length === 0 && next.has('roster-shortfall')) {
        next.delete('roster-shortfall');
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [
    requestedOutgoingInvites.length,
    pendingIncomingInvites.length,
    unloggedTeamStats.length,
    shortfallTeamStats.length
  ]);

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
    if (cloudUser?.emailVerified && hasLoadedInvites && pendingIncomingInvites.length > 0 && !isSettingsOpen) {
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
      showToast(`Opened ${matched.ownerName}'s shared teams`);
      return;
    }
    if (outgoingInvites.some((inv) => inv.id === pendingInviteLinkId)) {
      clearPendingInviteLink();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingInviteLinkId, cloudUser?.emailVerified, hasLoadedInvites, incomingInvites, outgoingInvites]);

  const isCoCoachInviteModalOpen = Boolean(coCoachInviteModalState);
  useEffect(() => {
    const anyModalOpen =
      isSettingsOpen ||
      isNotificationsOpen ||
      isResetModalOpen ||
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
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (cloudSyncTimerRef.current) clearTimeout(cloudSyncTimerRef.current);
    };
  }, []);

  const showToast = (msg: string, action?: ToastAction) => {
    setToastMessage(msg);
    setToastAction(action || null);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage('');
      setToastAction(null);
    }, action ? 8000 : 2600);
  };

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
    showToast('Cloud sync paused — changes saved locally');
  };

  const effectiveWorkspaceOwnerId = cloudUser ? activeWorkspaceOwnerId || cloudUser.uid : null;
  const isWorkspaceOwner = Boolean(!cloudUser || !effectiveWorkspaceOwnerId || effectiveWorkspaceOwnerId === cloudUser.uid);
  const activeSharedInvite =
    !isWorkspaceOwner && effectiveWorkspaceOwnerId
      ? activeIncomingInvites.find((inv) => inv.workspaceOwnerId === effectiveWorkspaceOwnerId) || null
      : null;

  useEffect(() => {
    writeStorage(ACTIVE_WORKSPACE_KEY, activeWorkspaceOwnerId || '');
  }, [activeWorkspaceOwnerId]);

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
                  showToast(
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
                  showToast(`${inv.coachName || inv.coachEmail} confirmed your co-coach invite!`);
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
                  showToast(`${inv.ownerName} approved your co-coach access!`, {
                    label: 'Open Teams',
                    onClick: () => {
                      setActiveWorkspaceOwnerId(inv.workspaceOwnerId);
                    }
                  });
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
            if (
              activeWorkspaceOwnerId &&
              activeWorkspaceOwnerId !== cloudUser.uid &&
              !activeSharedInvites.some((inv) => inv.workspaceOwnerId === activeWorkspaceOwnerId)
            ) {
              setActiveWorkspaceOwnerId(cloudUser.uid);
              showToast('Shared access ended — switched to your teams');
              return;
            }
          },
          onError: (err) => {
            reportCloudError(err);
          }
        });
      })
      .catch((err) => {
        if (!cancelled) reportCloudError(err);
      });

    return () => {
      cancelled = true;
      if (unsubInvites) unsubInvites();
    };
  }, [isAuthReady, cloudUser?.uid, cloudUser?.email, cloudUser?.emailVerified, activeWorkspaceOwnerId]);

  useEffect(() => {
    if (!isAuthReady) return;
    if (!cloudUser) {
      cloudReadyRef.current = false;
      workspaceExistsRef.current = false;
      cloudTeamIdsRef.current = new Set();
      editorEmailsRef.current = [];
      lastWorkspaceSigRef.current = '';
      lastTeamSigsRef.current = new Map();
      if (cloudSyncTimerRef.current) {
        clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
      return;
    }
    if (!cloudUser.emailVerified) {
      showToast('Please sign in with a verified Google account');
      return;
    }

    const actorUid = cloudUser.uid;
    const actorEmailLower = normalizeEmail(cloudUser.email);
    const targetOwnerId = activeWorkspaceOwnerId || actorUid;
    const targetIsOwner = targetOwnerId === actorUid;

    let cancelled = false;
    let unsubCloud: (() => void) | null = null;

    cloudReadyRef.current = false;
    workspaceExistsRef.current = false;
    cloudTeamIdsRef.current = new Set();
    editorEmailsRef.current = [];
    lastWorkspaceSigRef.current = '';
    lastTeamSigsRef.current = new Map();
    setIsCloudBusy(true);

    (async () => {
      try {
        const { bootstrapCloudWorkspace, subscribeToCloudWorkspace } = await loadCloudSync();
        if (cancelled) return;
        const result = await bootstrapCloudWorkspace(targetOwnerId, actorUid, actorEmailLower, appStateRef.current);
        if (cancelled) return;

        if (result.mode === 'missing_shared') {
          setActiveWorkspaceOwnerId(actorUid);
          showToast('Shared workspace unavailable — switched to your teams');
          return;
        }

        workspaceExistsRef.current = result.workspaceExists;
        cloudTeamIdsRef.current = result.cloudTeamIds;
        editorEmailsRef.current = result.editorEmails;

        let hasHydratedFromCloud = result.mode === 'uploaded';
        if (result.mode === 'uploaded') {
          lastWorkspaceSigRef.current = result.workspaceSig;
          lastTeamSigsRef.current = result.teamSigs;
          if (computeStateSignature(result.sanitizedState) !== computeStateSignature(appStateRef.current)) {
            setAppState(result.sanitizedState);
          }
          cloudReadyRef.current = true;
          showToast('Cloud sync enabled — local data uploaded');
        }

        unsubCloud = subscribeToCloudWorkspace(targetOwnerId, actorUid, actorEmailLower, {
          onState: ({ nextState, cloudTeamIds, editorEmails, workspaceSig, teamSigs, fromLocalPendingWrite }) => {
            if (cancelled) return;
            workspaceExistsRef.current = true;
            cloudTeamIdsRef.current = cloudTeamIds;
            editorEmailsRef.current = editorEmails;
            if (fromLocalPendingWrite) return;

            if (hasHydratedFromCloud && (cloudSyncTimerRef.current !== null || isPushingToCloudRef.current)) {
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

            lastWorkspaceSigRef.current = targetIsOwner
              ? computeWorkspaceMetaSignature(mergedIncoming, true)
              : workspaceSig;
            lastTeamSigsRef.current = teamSigs;

            if (nextFullSig !== localFullSig) {
              clearAllScoreDrafts();
              setAppState(mergedIncoming);
              if (!hasHydratedFromCloud) {
                showToast(targetIsOwner ? 'Synced data from cloud' : 'Loaded shared teams');
              }
            }
            hasHydratedFromCloud = true;
            cloudReadyRef.current = true;
          },
          onAccessRevoked: () => {
            if (cancelled) return;
            setActiveWorkspaceOwnerId(actorUid);
            showToast('Shared access ended — switched to your teams');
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
  }, [isAuthReady, cloudUser?.uid, cloudUser?.email, cloudUser?.emailVerified, activeWorkspaceOwnerId]);

  useEffect(() => {
    if (!cloudUser || !cloudUser.emailVerified || !effectiveWorkspaceOwnerId || !cloudReadyRef.current) return;

    const nextWorkspaceSig = computeWorkspaceMetaSignature(appState, isWorkspaceOwner);
    let hasChanges = nextWorkspaceSig !== lastWorkspaceSigRef.current;

    if (!hasChanges) {
      for (let idx = 0; idx < appState.teams.length; idx++) {
        const t = appState.teams[idx];
        if (lastTeamSigsRef.current.get(t.id) !== computeTeamSignature(t, idx)) {
          hasChanges = true;
          break;
        }
      }
    }

    if (!hasChanges && isWorkspaceOwner) {
      const localIds = new Set(appState.teams.map((t) => t.id));
      for (const cloudId of cloudTeamIdsRef.current) {
        if (!localIds.has(cloudId)) {
          hasChanges = true;
          break;
        }
      }
    }

    if (!hasChanges) return;

    if (cloudSyncTimerRef.current) {
      clearTimeout(cloudSyncTimerRef.current);
    }

    const delay = forceImmediatePushRef.current ? 0 : 700;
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
          const pushed = await pushStateToCloud(appStateRef.current, {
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
  }, [appState, cloudUser, effectiveWorkspaceOwnerId, isWorkspaceOwner]);

  // Live listener for active team's Parent RSVP poll & incoming responses
  const activeTeamRsvpPollId = activeTeam.rsvpPollId || '';
  const activeTeamIdForRsvp = activeTeam.id;

  useEffect(() => {
    if (!cloudUser || !cloudUser.emailVerified || !activeTeamRsvpPollId) {
      setActiveRsvpPoll(null);
      setActiveRsvpResponses([]);
      lastRsvpMetaSigRef.current = '';
      return;
    }

    const unsub = subscribeToRsvpPollAndResponses(activeTeamRsvpPollId, {
      onPoll: (poll) => {
        setActiveRsvpPoll(poll);
        if (poll) {
          lastRsvpMetaSigRef.current = JSON.stringify({
            pollId: poll.id,
            teamName: poll.teamName,
            date: poll.date,
            opponent: poll.opponent,
            location: poll.location,
            homeAway: poll.homeAway,
            checkInTime: poll.checkInTime,
            doublesTime: poll.doublesTime,
            singlesTime: poll.singlesTime,
            players: poll.players
          });
        }
      },
      onResponses: (responses) => {
        setActiveRsvpResponses(responses);
        if (responses.length === 0) return;
        const respByPlayer = new Map(responses.map((r) => [r.playerId, r]));

        // Compute activity events cleanly outside the React state updater (avoids StrictMode duplicates)
        const currentTeam = appStateRef.current.teams.find(
          (t) => t.id === activeTeamIdForRsvp && t.rsvpPollId === activeTeamRsvpPollId
        );
        const newEvents: RsvpActivityItem[] = [];
        if (currentTeam) {
          const prevPendingCount = currentTeam.players.filter((p) => p.status === 'pending').length;
          let nextPendingCount = prevPendingCount;

          for (const p of currentTeam.players) {
            const resp = respByPlayer.get(p.id);
            if (!resp) continue;
            const prevTs = p.rsvpUpdatedAtMs || 0;
            if (resp.updatedAtMs <= prevTs) continue;

            const nextWindow =
              resp.status === 'in' &&
              (resp.availabilityWindow === '1st Hr' || resp.availabilityWindow === '2nd Hr')
                ? resp.availabilityWindow
                : undefined;
            const nextNote = resp.note ? resp.note : undefined;

            if (p.status === 'pending' && resp.status !== 'pending') nextPendingCount -= 1;
            if (p.status !== 'pending' && resp.status === 'pending') nextPendingCount += 1;

            const pulledFromCourts: string[] = [];
            for (const c of currentTeam.courts) {
              if (c.isDefaulted) continue;
              if (!c.slots.includes(p.id)) continue;
              if (resp.status !== 'in' || (nextWindow && c.timeSlot !== nextWindow)) {
                pulledFromCourts.push(c.label);
              }
            }

            newEvents.push(
              buildRsvpActivityItem({
                teamId: currentTeam.id,
                teamName: currentTeam.name,
                playerId: p.id,
                playerName: p.name,
                prevStatus: p.status,
                prevWindow: p.availabilityWindow,
                prevNote: p.rsvpNote,
                nextStatus: resp.status,
                nextWindow,
                nextNote,
                pulledFromCourts,
                timestamp: resp.updatedAtMs || Date.now()
              })
            );
          }

          if (newEvents.length > 0 && prevPendingCount > 0 && nextPendingCount === 0) {
            const latestTs = Math.max(...newEvents.map((e) => e.timestamp));
            newEvents.push({
              id: `rsvp_ready_${currentTeam.id}_${latestTs}`,
              teamId: currentTeam.id,
              teamName: currentTeam.name,
              title: `All RSVPs in — ${currentTeam.name}`,
              message: `Everyone on ${currentTeam.name} has responded. Ready to finalize your lineup.`,
              kind: 'ready',
              timestamp: latestTs + 1,
              unread: true,
              targetStep: 2
            });
          }
        }

        setAppState((prev) => {
          let changed = false;
          const nextTeams = prev.teams.map((t) => {
            if (t.id !== activeTeamIdForRsvp || t.rsvpPollId !== activeTeamRsvpPollId) return t;
            const removedFromAll = new Set<string>();
            const restrictedWave = new Map<string, '1st Hr' | '2nd Hr'>();

            const nextPlayers = t.players.map((p) => {
              const resp = respByPlayer.get(p.id);
              if (!resp) return p;
              const prevTs = p.rsvpUpdatedAtMs || 0;
              if (resp.updatedAtMs <= prevTs) return p;

              const nextWindow =
                resp.status === 'in' && (resp.availabilityWindow === '1st Hr' || resp.availabilityWindow === '2nd Hr')
                  ? resp.availabilityWindow
                  : undefined;
              const nextNote = resp.note ? resp.note : undefined;

              changed = true;
              if (resp.status !== 'in') {
                removedFromAll.add(p.id);
              } else if (nextWindow) {
                restrictedWave.set(p.id, nextWindow);
              }

              const { availabilityWindow: _oldW, rsvpNote: _oldN, ...basePlayer } = p;
              return {
                ...basePlayer,
                status: resp.status,
                available: resp.status === 'in',
                ...(nextWindow ? { availabilityWindow: nextWindow } : {}),
                ...(nextNote ? { rsvpNote: nextNote } : {}),
                rsvpUpdatedAtMs: resp.updatedAtMs
              };
            });

            if (!changed) return t;

            const nextCourts =
              removedFromAll.size > 0 || restrictedWave.size > 0
                ? t.courts.map((c) => ({
                    ...c,
                    slots: c.slots.map((sid) => {
                      if (!sid) return '';
                      if (removedFromAll.has(sid)) return '';
                      const onlyWave = restrictedWave.get(sid);
                      if (onlyWave && c.timeSlot !== onlyWave) return '';
                      return sid;
                    })
                  }))
                : t.courts;

            return { ...t, players: nextPlayers, courts: nextCourts };
          });

          return changed ? { ...prev, teams: nextTeams } : prev;
        });

        if (newEvents.length > 0) {
          const existingIds = new Set(rsvpActivityRef.current.map((item) => item.id));
          const freshEvents = newEvents.filter((item) => !existingIds.has(item.id));
          if (freshEvents.length > 0) {
            setRsvpActivity((prev) => [...freshEvents.slice().reverse(), ...prev].slice(0, 25));

            const dropEvent = freshEvents.find((e) => e.kind === 'drop');
            const primaryEvent = dropEvent || freshEvents[freshEvents.length - 1];

            // Show in-app toast immediately for live awareness
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
            setToastMessage(
              freshEvents.length > 1 && !dropEvent
                ? `${freshEvents.length} new RSVP updates for ${primaryEvent.teamName}`
                : primaryEvent.title
            );
            setToastAction({
              label: primaryEvent.targetStep === 2 ? 'Lineup' : 'View',
              onClick: () => {
                setToastMessage('');
                setToastAction(null);
                setAppState((prev) =>
                  prev.teams.some((t) => t.id === primaryEvent.teamId)
                    ? { ...prev, activeTeamId: primaryEvent.teamId }
                    : prev
                );
                if (primaryEvent.checkInSubTab) setCheckInSubTab(primaryEvent.checkInSubTab);
                setCurrentStep(primaryEvent.targetStep);
              }
            });
            toastTimerRef.current = setTimeout(() => {
              setToastMessage('');
              setToastAction(null);
            }, 4500);

            // Send native OS/browser notification if enabled
            const prefs = notificationPrefsRef.current;
            if (prefs.enabled) {
              const eligible = freshEvents.filter((e) =>
                e.kind === 'drop' ? prefs.lineupDrops : prefs.rsvpUpdates
              );
              if (eligible.length === 1) {
                const ev = eligible[0];
                void sendLocalPushNotification({
                  title: ev.title,
                  body: ev.message,
                  tag: `rsvp-${ev.teamId}-${ev.playerId || 'team'}`,
                  teamId: ev.teamId,
                  step: ev.targetStep,
                  checkInSubTab: ev.checkInSubTab
                });
              } else if (eligible.length > 1) {
                const lead = eligible.find((e) => e.kind === 'drop') || eligible[0];
                void sendLocalPushNotification({
                  title: lead.kind === 'drop' ? lead.title : `${eligible.length} new RSVP updates`,
                  body:
                    lead.kind === 'drop'
                      ? lead.message
                      : `Availability updated for ${eligible.length} players on ${lead.teamName}.`,
                  tag: `rsvp-batch-${lead.teamId}`,
                  teamId: lead.teamId,
                  step: lead.targetStep,
                  checkInSubTab: lead.checkInSubTab
                });
              }
            }
          }
        }
      },
      onError: (err) => {
        reportCloudError(err);
      }
    });

    return () => {
      unsub();
    };
  }, [cloudUser, activeTeamRsvpPollId, activeTeamIdForRsvp]);

  // Keep live RSVP poll match details & roster in sync when coach edits them
  const activeRsvpMetaSig = activeTeamRsvpPollId
    ? JSON.stringify({
        pollId: activeTeamRsvpPollId,
        teamName: activeTeam.name.trim() || 'My JTT Team',
        date: activeTeam.matchInfo.date,
        opponent: activeTeam.matchInfo.opponent,
        location: activeTeam.matchInfo.location,
        homeAway: activeTeam.matchInfo.homeAway === 'Away' ? 'Away' : 'Home',
        checkInTime: activeTeam.matchInfo.checkInTime,
        doublesTime: activeTeam.matchInfo.doublesTime,
        singlesTime: activeTeam.matchInfo.singlesTime,
        players: buildRsvpPollPlayers(activeTeam).players
      })
    : '';

  useEffect(() => {
    if (
      !cloudUser ||
      !cloudUser.emailVerified ||
      !activeTeamRsvpPollId ||
      !activeRsvpPoll ||
      activeRsvpPoll.id !== activeTeamRsvpPollId ||
      isViewOnlyMode
    ) {
      return;
    }
    if (!activeRsvpMetaSig || activeRsvpMetaSig === lastRsvpMetaSigRef.current) return;

    if (rsvpMetaTimerRef.current) {
      clearTimeout(rsvpMetaTimerRef.current);
    }

    const pollId = activeTeamRsvpPollId;
    const teamSnapshot = activeTeam;
    const actorUid = cloudUser.uid;
    const nextSig = activeRsvpMetaSig;

    rsvpMetaTimerRef.current = setTimeout(() => {
      rsvpMetaTimerRef.current = null;
      void syncRsvpPollMetadata(pollId, teamSnapshot, actorUid)
        .then(() => {
          lastRsvpMetaSigRef.current = nextSig;
        })
        .catch(() => {
          // Silent retry on next edit
        });
    }, 1200);

    return () => {
      if (rsvpMetaTimerRef.current) {
        clearTimeout(rsvpMetaTimerRef.current);
        rsvpMetaTimerRef.current = null;
      }
    };
  }, [activeRsvpMetaSig, activeRsvpPoll, activeTeam, activeTeamRsvpPollId, cloudUser, isViewOnlyMode]);

  const handleCreateRsvpLink = async () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (!cloudUser || !cloudUser.emailVerified || !effectiveWorkspaceOwnerId) {
      openSettingsModal('sync');
      return showToast('Sign in with Google to create a live RSVP link');
    }
    if (isRsvpBusy) return;
    setIsRsvpBusy(true);
    try {
      if (!workspaceExistsRef.current) {
        const { pushStateToCloud } = await loadCloudSync();
        const pushed = await pushStateToCloud(appStateRef.current, {
          workspaceOwnerId: effectiveWorkspaceOwnerId,
          actorUid: cloudUser.uid,
          isOwner: isWorkspaceOwner,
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
      }

      const previousPollId = activeTeam.rsvpPollId;
      const poll = await createRsvpPoll(activeTeam, effectiveWorkspaceOwnerId, cloudUser.uid);
      if (previousPollId && previousPollId !== poll.id) {
        void setRsvpPollOpenState(previousPollId, false, cloudUser.uid).catch(() => {});
      }

      forceImmediatePushRef.current = true;
      const rotatedNowMs = Date.now();
      updateActiveTeam((t) => ({
        ...t,
        rsvpPollId: poll.id,
        ...(previousPollId
          ? {
              players: t.players.map((p) => {
                if (!p.rsvpNote) return p;
                const { rsvpNote: _n, ...base } = p;
                return { ...base, rsvpUpdatedAtMs: rotatedNowMs };
              })
            }
          : {})
      }));
      setActiveRsvpPoll(poll);
      setActiveRsvpResponses([]);
      const url = buildRsvpUrl(poll.id);
      if (url) {
        copyPlainText(url, 'Parent RSVP link');
      } else {
        showToast('Parent RSVP link created');
      }
    } catch {
      showToast('Could not create RSVP link — check connection and retry');
    } finally {
      setIsRsvpBusy(false);
    }
  };

  const handleToggleRsvpOpen = async () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (!cloudUser || !cloudUser.emailVerified || !activeTeam.rsvpPollId || isRsvpBusy) return;
    const nextOpen = activeRsvpPoll ? !activeRsvpPoll.isOpen : false;
    setIsRsvpBusy(true);
    try {
      await setRsvpPollOpenState(activeTeam.rsvpPollId, nextOpen, cloudUser.uid);
      setActiveRsvpPoll((prev) => (prev ? { ...prev, isOpen: nextOpen } : prev));
      showToast(nextOpen ? 'Parent RSVP link enabled' : 'Parent RSVP link disabled');
    } catch {
      showToast('Could not update RSVP status');
    } finally {
      setIsRsvpBusy(false);
    }
  };

  const handleCopyRsvpLink = () => {
    if (!activeTeam.rsvpPollId) return;
    const url = buildRsvpUrl(activeTeam.rsvpPollId);
    if (url) copyPlainText(url, 'Parent RSVP link');
  };

  const handleCloudSignIn = async () => {
    if (!isAuthReady || isCloudBusy) return;
    setIsCloudBusy(true);
    try {
      const { signInWithGoogle } = await loadFirebase();
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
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
      setIsBackgroundPushReady(false);
      const { signOutUser } = await loadFirebase();
      await signOutUser();
      setActiveWorkspaceOwnerId(null);
      showToast('Signed out — local copy kept on this device');
    } catch {
      showToast('Could not sign out');
    } finally {
      setIsCloudBusy(false);
    }
  };

  const handlePushLocalToCloud = async () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (!cloudUser || !cloudUser.emailVerified || !effectiveWorkspaceOwnerId) return showToast('Sign in with Google first');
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
    setSessionLoggedTeamIds(new Set());
    setSwapSource(null);
    setActiveSlotPicker(null);
    setActiveScorecardCourtId(null);
    setOpenCourtMenuId(null);
  };

  const handleTextCoCoachInvite = (invite: CoachInviteRecord, explicitPhone?: string) => {
    const inviteUrl = buildCoachInviteUrl(invite.id);
    const ownerLabel = cloudUser?.displayName?.trim() || invite.ownerName || 'Your head coach';
    const greeting = invite.inviteeName ? `Hi ${invite.inviteeName} — ` : '';
    const body = `${greeting}${ownerLabel} invited you to co-manage JTT lineups. Tap the link to sign in with Google and request access:\n${inviteUrl}`;
    const phone = (explicitPhone ?? invitePhonesMap[invite.id] ?? '').trim();
    window.location.href = buildSmsHref(phone ? [phone] : [], body);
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
      const { createLinkCoCoachInvite, pushStateToCloud } = await loadCloudSync();
      if (!workspaceExistsRef.current) {
        const pushed = await pushStateToCloud(appStateRef.current, {
          workspaceOwnerId: cloudUser.uid,
          actorUid: cloudUser.uid,
          isOwner: true,
          editorEmails: editorEmailsRef.current,
          knownWorkspaceExists: false,
          knownCloudTeamIds: cloudTeamIdsRef.current,
          lastSyncedWorkspaceSig: lastWorkspaceSigRef.current,
          lastSyncedTeamSigs: lastTeamSigsRef.current,
          forceAll: true
        });
        workspaceExistsRef.current = pushed.workspaceExists;
        cloudTeamIdsRef.current = pushed.cloudTeamIds;
        lastWorkspaceSigRef.current = pushed.workspaceSig;
        lastTeamSigsRef.current = pushed.teamSigs;
      }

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
        setActiveWorkspaceOwnerId(cloudUser.uid);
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
      setIsBackgroundPushReady(false);
      const { signOutUser, signInWithGoogle } = await loadFirebase();
      await signOutUser();
      setActiveWorkspaceOwnerId(null);
      setHasLoadedInvites(false);
      setFetchedLinkInvite(null);
      setDismissedInviteModal(false);
      const result = await signInWithGoogle();
      showToast(`Signed in as ${result.user.displayName || result.user.email || 'Coach'}`);
    } catch (err) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: string }).code) : '';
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
        setActiveWorkspaceOwnerId(cloudUser.uid);
      }
      showToast(`Left ${invite.ownerName}'s shared teams`);
    } catch (err) {
      reportCloudError(err);
    } finally {
      setIsCloudBusy(false);
    }
  };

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

  const deleteTeam = (teamId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (cloudUser && !isWorkspaceOwner) return showToast('Only the workspace owner can remove teams');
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
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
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
    if (isViewOnlyMode) return;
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

  const addScheduledMatches = (matches: ScheduledMatch[]) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (matches.length === 0) return;
    const existingCount = activeTeam.schedule?.length || 0;
    const room = Math.max(0, MAX_SCHEDULE - existingCount);
    if (room === 0) {
      showToast(`Season Schedule is full (${MAX_SCHEDULE} matches max)`);
      return;
    }
    const toAdd = matches.slice(0, room);
    updateActiveTeam((t) => ({
      ...t,
      schedule: [...(t.schedule || []), ...toAdd]
    }));
    showToast(
      `Added ${toAdd.length} match${toAdd.length === 1 ? '' : 'es'} to Season Schedule`
    );
  };

  const updateScheduledMatch = (matchId: string, patch: Partial<ScheduledMatch>) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    updateActiveTeam((t) => ({
      ...t,
      schedule: (t.schedule || []).map((item) =>
        item.id === matchId ? { ...item, ...patch } : item
      )
    }));
  };

  const removeScheduledMatch = (matchId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    updateActiveTeam((t) => ({
      ...t,
      schedule: (t.schedule || []).filter((m) => m.id !== matchId)
    }));
    showToast('Removed match from Season Schedule');
  };

  const loadScheduledMatch = (matchId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const target = (activeTeam.schedule || []).find((m) => m.id === matchId);
    if (!target) return;
    const prevMatchInfo = { ...activeTeam.matchInfo };
    const prevSchedule = [...(activeTeam.schedule || [])];
    const teamId = activeTeam.id;
    updateActiveTeam((t) => ({
      ...t,
      matchInfo: applyScheduledMatchToInfo(t.matchInfo, target),
      schedule: (t.schedule || []).filter((m) => m.id !== matchId)
    }));
    const label = target.opponent ? `vs ${target.opponent}` : target.date || 'scheduled match';
    showToast(`Loaded ${label}`, {
      label: 'Undo',
      onClick: () => {
        setAppState((prev) => ({
          ...prev,
          teams: prev.teams.map((t) =>
            t.id === teamId ? { ...t, matchInfo: prevMatchInfo, schedule: prevSchedule } : t
          )
        }));
        showToast('Restored previous match details');
      }
    });
  };

  const isActiveDetailsLocked = isViewOnlyMode || Boolean(activeTeam.matchInfo.locked);
  const isActiveLineupLocked = isViewOnlyMode || Boolean(activeTeam.matchInfo.lineupLocked);

  const toggleDetailsLock = () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    updateActiveTeam((t) => ({
      ...t,
      matchInfo: { ...t.matchInfo, locked: !t.matchInfo.locked }
    }));
  };

  const toggleLineupLock = () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const nextLocked = !activeTeam.matchInfo.lineupLocked;
    updateActiveTeam((t) => ({
      ...t,
      matchInfo: { ...t.matchInfo, lineupLocked: nextLocked }
    }));
    if (nextLocked) {
      setSwapSource(null);
      setOpenCourtMenuId(null);
      setActiveSlotPicker(null);
    }
    showToast(nextLocked ? 'Lineup locked' : 'Lineup unlocked');
  };

  const updateMatchInfo = <K extends keyof MatchInfo>(field: K, value: MatchInfo[K]) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (activeTeam.matchInfo.locked) return showToast('Match details are locked');
    updateActiveTeam((t) => ({
      ...t,
      matchInfo: { ...t.matchInfo, [field]: value }
    }));
  };

  const updateMatchDate = (nextDate: string, applyAll = false) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (activeTeam.matchInfo.locked) return showToast('Match details are locked');
    if (applyAll && appState.teams.length > 1) {
      const unlockedCount = appState.teams.filter((t) => !t.matchInfo.locked).length;
      const lockedCount = appState.teams.length - unlockedCount;
      setAppState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) =>
          t.matchInfo.locked
            ? t
            : {
                ...t,
                matchInfo: { ...t.matchInfo, date: nextDate }
              }
        )
      }));
      const skippedNote = lockedCount > 0 ? ` (${lockedCount} locked skipped)` : '';
      showToast(
        nextDate
          ? `Match date set to ${nextDate} for ${unlockedCount} team${unlockedCount === 1 ? '' : 's'}${skippedNote}`
          : `Cleared match date for ${unlockedCount} team${unlockedCount === 1 ? '' : 's'}${skippedNote}`
      );
    } else {
      updateMatchInfo('date', nextDate);
    }
  };

  const setPlayerStatus = (playerId: string, status: PlayerStatus) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const nowMs = Date.now();
    updateActiveTeam((t) => ({
      ...t,
      players: t.players.map((p) => {
        if (p.id !== playerId) return p;
        const { availabilityWindow: _w, rsvpNote: _n, ...base } = p;
        return {
          ...base,
          status,
          available: status === 'in',
          ...(status === 'in' && p.availabilityWindow ? { availabilityWindow: p.availabilityWindow } : {}),
          ...(status !== 'pending' && p.rsvpNote ? { rsvpNote: p.rsvpNote } : {}),
          rsvpUpdatedAtMs: nowMs
        };
      }),
      courts: status !== 'in'
        ? t.courts.map((c) => ({ ...c, slots: c.slots.map((sid) => (sid === playerId ? '' : sid)) }))
        : t.courts
    }));
  };

  const clearPlayerAvailabilityWindow = (playerId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const nowMs = Date.now();
    updateActiveTeam((t) => ({
      ...t,
      players: t.players.map((p) => {
        if (p.id !== playerId) return p;
        const { availabilityWindow: _w, ...base } = p;
        return { ...base, rsvpUpdatedAtMs: nowMs };
      })
    }));
    showToast('Cleared hour restriction — available both hours');
  };

  const clearPlayerRsvpNote = (playerId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const nowMs = Date.now();
    updateActiveTeam((t) => ({
      ...t,
      players: t.players.map((p) => {
        if (p.id !== playerId) return p;
        const { rsvpNote: _n, ...base } = p;
        return { ...base, rsvpUpdatedAtMs: nowMs };
      })
    }));
    showToast('Cleared parent note');
  };

  const markAllStatus = (status: PlayerStatus) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const nowMs = Date.now();
    updateActiveTeam((t) => ({
      ...t,
      players: t.players.map((p) => {
        const { availabilityWindow: _w, rsvpNote: _n, ...base } = p;
        return {
          ...base,
          status,
          available: status === 'in',
          ...(status === 'in' && p.availabilityWindow ? { availabilityWindow: p.availabilityWindow } : {}),
          ...(status !== 'pending' && p.rsvpNote ? { rsvpNote: p.rsvpNote } : {}),
          rsvpUpdatedAtMs: nowMs
        };
      }),
      courts: status !== 'in' ? t.courts.map((c) => ({ ...c, slots: c.slots.map(() => '') })) : t.courts
    }));
  };

  const assignPlayerToSlot = (courtId: string, slotIdx: number, playerId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    updateActiveTeam((t) => {
      const targetCourt = t.courts.find((c) => c.id === courtId);
      if (!targetCourt) return t;
      return {
        ...t,
        courts: t.courts.map((c) => {
          let nextSlots = [...c.slots];
          if (playerId && c.timeSlot === targetCourt.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === playerId ? '' : sid));
          }
          if (c.id === courtId) {
            nextSlots[slotIdx] = playerId || '';
            if (playerId && c.isDefaulted) {
              const { isDefaulted: _cleared, ...rest } = c;
              return { ...rest, slots: nextSlots };
            }
          }
          return { ...c, slots: nextSlots };
        })
      };
    });
    setActiveSlotPicker(null);
  };

  const handleSwapTap = (courtId: string, slotIdx: number) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    if (!swapSource) {
      setSwapSource({ courtId, slotIdx });
      return;
    }
    if (swapSource.courtId === courtId && swapSource.slotIdx === slotIdx) {
      setSwapSource(null);
      return;
    }
    updateActiveTeam((t) => {
      const cA = t.courts.find((c) => c.id === swapSource.courtId);
      const cB = t.courts.find((c) => c.id === courtId);
      if (!cA || !cB) return t;
      const valA = cA.slots[swapSource.slotIdx];
      const valB = cB.slots[slotIdx];
      const crossWave = cA.timeSlot !== cB.timeSlot;
      return {
        ...t,
        courts: t.courts.map((c) => {
          let nextSlots = [...c.slots];
          if (crossWave && valA && c.timeSlot === cB.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === valA ? '' : sid));
          }
          if (crossWave && valB && c.timeSlot === cA.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === valB ? '' : sid));
          }
          if (c.id === cA.id) nextSlots[swapSource.slotIdx] = valB;
          if (c.id === cB.id) nextSlots[slotIdx] = valA;
          return { ...c, slots: nextSlots };
        })
      };
    });
    setSwapSource(null);
    showToast('Players swapped');
  };

  const handleLineupDrop = (
    source: { kind: 'slot'; courtId: string; slotIdx: number } | { kind: 'sub'; playerId: string },
    target: { kind: 'slot'; courtId: string; slotIdx: number } | { kind: 'subs' }
  ) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');

    if (source.kind === 'sub' && target.kind === 'subs') return;

    if (source.kind === 'slot' && target.kind === 'subs') {
      const srcCourt = activeTeam.courts.find((c) => c.id === source.courtId);
      const pid = srcCourt?.slots[source.slotIdx] || '';
      if (!srcCourt || !pid) return;
      const pName = activeTeam.players.find((p) => p.id === pid)?.name || 'Player';
      updateActiveTeam((t) => ({
        ...t,
        courts: t.courts.map((c) => {
          if (c.id !== source.courtId) return c;
          const nextSlots = [...c.slots];
          nextSlots[source.slotIdx] = '';
          return { ...c, slots: nextSlots };
        })
      }));
      setSwapSource(null);
      showToast(`Moved ${pName} to Subs`);
      return;
    }

    if (source.kind === 'sub' && target.kind === 'slot') {
      const targetCourt = activeTeam.courts.find((c) => c.id === target.courtId);
      if (!targetCourt) return;
      const subPlayer = activeTeam.players.find((p) => p.id === source.playerId);
      if (!subPlayer) return;
      const prevPid = targetCourt.slots[target.slotIdx];
      if (prevPid === source.playerId) return;
      const prevName = prevPid ? activeTeam.players.find((p) => p.id === prevPid)?.name : '';
      updateActiveTeam((t) => ({
        ...t,
        courts: t.courts.map((c) => {
          let nextSlots = [...c.slots];
          if (c.timeSlot === targetCourt.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === source.playerId ? '' : sid));
          }
          if (c.id === target.courtId) {
            nextSlots[target.slotIdx] = source.playerId;
          }
          return { ...c, slots: nextSlots };
        })
      }));
      setSwapSource(null);
      showToast(
        prevName
          ? `Swapped ${subPlayer.name} in for ${prevName}`
          : `Assigned ${subPlayer.name} to ${targetCourt.label}`
      );
      return;
    }

    if (source.kind === 'slot' && target.kind === 'slot') {
      if (source.courtId === target.courtId && source.slotIdx === target.slotIdx) return;
      const cA = activeTeam.courts.find((c) => c.id === source.courtId);
      const cB = activeTeam.courts.find((c) => c.id === target.courtId);
      if (!cA || !cB) return;
      const valA = cA.slots[source.slotIdx];
      const valB = cB.slots[target.slotIdx];
      if (!valA && !valB) return;
      const crossWave = cA.timeSlot !== cB.timeSlot;
      const nameA = valA ? activeTeam.players.find((p) => p.id === valA)?.name || 'Player' : '';
      const nameB = valB ? activeTeam.players.find((p) => p.id === valB)?.name || 'Player' : '';

      updateActiveTeam((t) => ({
        ...t,
        courts: t.courts.map((c) => {
          let nextSlots = [...c.slots];
          if (crossWave && valA && c.timeSlot === cB.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === valA ? '' : sid));
          }
          if (crossWave && valB && c.timeSlot === cA.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === valB ? '' : sid));
          }
          if (c.id === cA.id) nextSlots[source.slotIdx] = valB;
          if (c.id === cB.id) nextSlots[target.slotIdx] = valA;
          return { ...c, slots: nextSlots };
        })
      }));
      setSwapSource(null);
      if (nameA && nameB) {
        showToast(`Swapped ${nameA} & ${nameB}`);
      } else if (nameA) {
        showToast(`Moved ${nameA} to ${cB.label}`);
      } else if (nameB) {
        showToast(`Moved ${nameB} to ${cA.label}`);
      }
    }
  };

  const smartAutoFillLineup = () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    const inCountNow = activeTeam.players.filter((p) => p.status === 'in').length;
    if (inCountNow === 0) {
      showToast('Mark players IN on Check-In first');
      return;
    }

    const result = buildAutoFilledCourts(activeTeam);
    updateActiveTeam((t) => ({
      ...t,
      courts: result.courts
    }));

    const subsLeft = Math.max(0, result.inCount - result.distinctPlayersScheduled);
    if (result.autoSplitHours) {
      showToast('Auto-split 1D + 1S per hour for 3 players — different Doubles & Singles each hour');
    } else if (result.filledSlots < result.totalSlots && result.inCount === 3) {
      showToast('All 3 IN players scheduled — move 1 Doubles to 2nd Hr for Split Hr');
    } else if (subsLeft === 0) {
      showToast(
        `Scheduled all ${result.distinctPlayersScheduled} IN players — balanced by Singles & Doubles history`
      );
    } else {
      showToast(
        `Auto-filled ${result.distinctPlayersScheduled} players (${subsLeft} ${
          subsLeft === 1 ? 'sub' : 'subs'
        }) — balanced by play & format history`
      );
    }
  };

  const addCourt = (type: CourtType = 'Doubles') => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    updateActiveTeam((t) => ({
      ...t,
      courts: [...t.courts, createCourt(type, t.courts.filter((c) => c.type === type).length + 1)]
    }));
  };

  const moveCourtTimeSlot = (courtId: string, targetSlot: TimeSlot) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    const targetCourt = activeTeam.courts.find((c) => c.id === courtId);
    if (!targetCourt) return;
    if (targetCourt.timeSlot === targetSlot) {
      setOpenCourtMenuId(null);
      return;
    }

    const busyInTarget = new Set<string>();
    activeTeam.courts.forEach((c) => {
      if (c.id !== courtId && c.timeSlot === targetSlot) {
        c.slots.forEach((pid) => {
          if (pid) busyInTarget.add(pid);
        });
      }
    });

    const clearedNames: string[] = [];
    const nextSlots = targetCourt.slots.map((pid) => {
      if (pid && busyInTarget.has(pid)) {
        const player = activeTeam.players.find((p) => p.id === pid);
        clearedNames.push(player?.name || 'a player');
        return '';
      }
      return pid;
    });

    updateActiveTeam((t) => ({
      ...t,
      courts: t.courts.map((c) =>
        c.id === courtId ? { ...c, timeSlot: targetSlot, slots: nextSlots } : c
      )
    }));
    setOpenCourtMenuId(null);
    setSwapSource(null);
    const targetTime = (
      targetSlot === '1st Hr' ? activeTeam.matchInfo.doublesTime : activeTeam.matchInfo.singlesTime
    ).trim();
    const hourLabel = targetTime || (targetSlot === '1st Hr' ? '1st Hour' : '2nd Hour');
    if (clearedNames.length > 0) {
      showToast(`Moved ${targetCourt.label} to ${hourLabel} (cleared ${clearedNames.join(', ')} — already playing)`);
    } else {
      showToast(`Moved ${targetCourt.label} to ${hourLabel}`);
    }
  };

  const toggleCourtDefault = (courtId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    const targetCourt = activeTeam.courts.find((c) => c.id === courtId);
    if (!targetCourt) return;
    const nextDefaulted = !targetCourt.isDefaulted;

    updateActiveTeam((t) => ({
      ...t,
      courts: t.courts.map((c) => {
        if (c.id !== courtId) return c;
        if (nextDefaulted) {
          return { ...c, isDefaulted: true, slots: c.slots.map(() => '') };
        }
        const { isDefaulted: _removed, ...rest } = c;
        return rest;
      })
    }));

    setOpenCourtMenuId(null);
    if (nextDefaulted) {
      if (swapSource?.courtId === courtId) setSwapSource(null);
      if (activeSlotPicker?.courtId === courtId) setActiveSlotPicker(null);
      showToast(`Marked ${targetCourt.label} as Defaulted`);
    } else {
      showToast(`Restored ${targetCourt.label}`);
    }
  };

  const removeCourt = (courtId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    if (activeTeam.courts.length <= 1) return showToast('Keep at least one court');
    const teamId = activeTeam.id;
    const removedIdx = activeTeam.courts.findIndex((c) => c.id === courtId);
    const removedCourt = removedIdx >= 0 ? activeTeam.courts[removedIdx] : null;
    updateActiveTeam((t) => ({ ...t, courts: t.courts.filter((c) => c.id !== courtId) }));
    setOpenCourtMenuId(null);
    if (removedCourt) {
      showToast(`Removed ${removedCourt.label}`, {
        label: 'Undo',
        onClick: () => {
          setAppState((prev) => ({
            ...prev,
            teams: prev.teams.map((t) => {
              if (t.id !== teamId || t.courts.some((c) => c.id === removedCourt.id)) return t;
              const nextCourts = [...t.courts];
              nextCourts.splice(Math.min(removedIdx, nextCourts.length), 0, removedCourt);
              return { ...t, courts: nextCourts };
            })
          }));
          showToast(`Restored ${removedCourt.label}`);
        }
      });
    }
  };

  const handleQuickScoreInput = (courtId: string, side: 'our' | 'opp', value: string, flatIdx: number) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const clean = String(value || '').replace(/[^0-9]/g, '').slice(0, 2);
    updateCourtById(courtId, (c) => ({ ...c, [side === 'our' ? 'ourScore' : 'oppScore']: clean }));
    if (clean.length >= 1 && quickScoreRefs.current[flatIdx + 1]) {
      quickScoreRefs.current[flatIdx + 1]?.focus();
      quickScoreRefs.current[flatIdx + 1]?.select?.();
    }
  };

  const logActiveTeamFromScorecard = () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (sessionLoggedTeamIds.has(activeTeam.id)) return;
    const record = buildMatchHistoryEntry(activeTeam);
    updateActiveTeam((t) => ({ ...t, history: [record, ...t.history] }));
    setSessionLoggedTeamIds((prev) => new Set(prev).add(activeTeam.id));
    showToast(`Logged ${activeTeam.name} to History`);
  };

  const confirmLogSelectedTeams = () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const targetIds = appState.teams.filter((t) => selectedLogTeamIds.has(t.id)).map((t) => t.id);
    if (targetIds.length === 0) return;
    const idSet = new Set(targetIds);
    setAppState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => {
        if (!idSet.has(t.id)) return t;
        return { ...t, history: [buildMatchHistoryEntry(t), ...t.history] };
      })
    }));
    setSessionLoggedTeamIds((prev) => {
      const next = new Set(prev);
      targetIds.forEach((id) => next.add(id));
      return next;
    });
    setIsLogTeamPickerOpen(false);
    showToast(`Logged ${targetIds.length} match${targetIds.length === 1 ? '' : 'es'}`);
  };

  const restoreLoggedMatchSnapshot = (snapshot: {
    teamId: string;
    index: number;
    match: MatchHistoryEntry;
  }) => {
    setAppState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => {
        if (t.id !== snapshot.teamId) return t;
        const nextDeleted = (t.deletedHistory || []).filter((d) => d.id !== snapshot.match.id);
        if (t.history.some((m) => m.id === snapshot.match.id)) {
          return { ...t, deletedHistory: nextDeleted };
        }
        const nextHistory = [...t.history];
        nextHistory.splice(Math.min(snapshot.index, nextHistory.length), 0, snapshot.match);
        return { ...t, history: nextHistory, deletedHistory: nextDeleted };
      })
    }));
    setLastDeletedMatch((curr) => (curr?.match.id === snapshot.match.id ? null : curr));
    showToast('Match restored');
  };

  const deleteLoggedMatch = (matchId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const teamId = activeTeam.id;
    const removedIdx = activeTeam.history.findIndex((m) => m.id === matchId);
    const removedMatch = removedIdx >= 0 ? activeTeam.history[removedIdx] : null;
    updateActiveTeam((t) => {
      const nextHistory = t.history.filter((m) => m.id !== matchId);
      const nextDeleted = removedMatch
        ? pruneDeletedHistory([
            { ...removedMatch, deletedAt: new Date().toISOString() },
            ...(t.deletedHistory || []).filter((d) => d.id !== removedMatch.id)
          ])
        : t.deletedHistory || [];
      return { ...t, history: nextHistory, deletedHistory: nextDeleted };
    });
    if (removedMatch) {
      const snapshot = { teamId, index: removedIdx, match: removedMatch };
      setLastDeletedMatch(snapshot);
      showToast('Moved to Recently Deleted', {
        label: 'Undo',
        onClick: () => restoreLoggedMatchSnapshot(snapshot)
      });
    } else {
      showToast('Match removed');
    }
  };

  const restoreDeletedMatch = (matchId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const trashed = (activeTeam.deletedHistory || []).find((m) => m.id === matchId);
    if (!trashed) return;
    const { deletedAt: _unusedDeletedAt, ...restoredEntry } = trashed;
    void _unusedDeletedAt;
    updateActiveTeam((t) => ({
      ...t,
      history: t.history.some((m) => m.id === restoredEntry.id)
        ? t.history
        : [restoredEntry, ...t.history],
      deletedHistory: (t.deletedHistory || []).filter((d) => d.id !== matchId)
    }));
    setLastDeletedMatch((curr) => (curr?.match.id === matchId ? null : curr));
    showToast(`Restored vs ${restoredEntry.opponent || 'Opponent'}`);
  };

  const permanentlyDeleteMatch = (matchId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    updateActiveTeam((t) => ({
      ...t,
      deletedHistory: (t.deletedHistory || []).filter((d) => d.id !== matchId)
    }));
    setLastDeletedMatch((curr) => (curr?.match.id === matchId ? null : curr));
    showToast('Permanently deleted match');
  };

  const emptyDeletedMatches = () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const teamId = activeTeam.id;
    updateActiveTeam((t) => ({ ...t, deletedHistory: [] }));
    setLastDeletedMatch((curr) => (curr?.teamId === teamId ? null : curr));
    showToast('Cleared Recently Deleted');
  };

  const updateLoggedMatch = (updated: MatchHistoryEntry) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    updateActiveTeam((t) => ({
      ...t,
      history: t.history.map((m) => (m.id === updated.id ? updated : m))
    }));
    showToast('Match updated');
  };

  const addPastMatch = (entry: MatchHistoryEntry, position: 'top' | 'bottom' = 'bottom') => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    updateActiveTeam((t) => ({
      ...t,
      history: position === 'top' ? [entry, ...t.history] : [...t.history, entry]
    }));
    showToast(`Added match vs ${entry.opponent || 'Opponent'}`);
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

  const openSettingsModal = (tab: SettingsTab = 'hub') => {
    setSettingsTab(tab);
    setPendingDeletePlayerId(null);
    setPendingDeleteTeamId(null);
    setSettingsFileError('');
    setIsSettingsOpen(true);
  };

  const importRosterCsvText = (csvText: string): boolean => {
    if (isViewOnlyMode) {
      showToast('View-Only Mode is active');
      return false;
    }
    const entries = parseRosterCsv(csvText);
    if (entries.length === 0) {
      showToast('No valid rows found in file');
      return false;
    }

    let matchedCount = 0;
    let addedPhonesCount = 0;
    let addedPlayersCount = 0;

    updateActiveTeam((t) => {
      const matchedEntrySet = new Set<number>();
      const updatedPlayers = t.players.map((pl) => {
        const incomingPhones: string[] = [];
        entries.forEach((entry, idx) => {
          if (findMatchingContact(pl.name, [entry])) {
            matchedEntrySet.add(idx);
            if (entry.phones.length > 0) {
              incomingPhones.push(...entry.phones);
            }
          }
        });
        if (incomingPhones.length === 0) return pl;

        const existing = getPlayerPhones(pl);
        const updated = applyPhonesToPlayer(pl, [...existing, ...incomingPhones]);
        const nextPhones = getPlayerPhones(updated);
        const diff = Math.max(0, nextPhones.length - existing.length);
        if (diff > 0) {
          matchedCount++;
          addedPhonesCount += diff;
        }
        return updated;
      });

      const newPlayers: Team['players'] = [];
      entries.forEach((entry, idx) => {
        if (matchedEntrySet.has(idx)) return;
        const basePlayer: Team['players'][number] = {
          id: uid('p'),
          name: entry.name,
          gender: entry.gender || '',
          status: 'pending',
          available: false
        };
        newPlayers.push(entry.phones.length > 0 ? applyPhonesToPlayer(basePlayer, entry.phones) : basePlayer);
        addedPlayersCount++;
        addedPhonesCount += entry.phones.length;
      });

      return { ...t, players: [...updatedPlayers, ...newPlayers] };
    });

    if (addedPlayersCount > 0 && matchedCount > 0) {
      showToast(`Added ${addedPlayersCount} new · updated phones for ${matchedCount}`);
    } else if (matchedCount > 0) {
      showToast(
        `Updated ${addedPhonesCount} phone${addedPhonesCount === 1 ? '' : 's'} across ${matchedCount} player${matchedCount === 1 ? '' : 's'}`
      );
    } else if (addedPlayersCount > 0) {
      showToast(`Imported ${addedPlayersCount} player${addedPlayersCount === 1 ? '' : 's'}`);
    } else {
      showToast('All matching players already have these phone numbers');
    }
    return true;
  };

  const handleCsvRosterUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (isViewOnlyMode) {
      e.target.value = '';
      return showToast('View-Only Mode is active');
    }
    const reader = new FileReader();
    reader.onload = () => {
      importRosterCsvText(String(reader.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const resetTemplateToDefault = (key: TemplateKey) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const defaults: Record<TemplateKey, string> = {
      availability: DEFAULT_AVAILABILITY_TEMPLATE,
      followup: DEFAULT_FOLLOWUP_TEMPLATE,
      lineup: DEFAULT_LINEUP_TEMPLATE
    };
    setAppState((prev) => ({
      ...prev,
      templates: { ...prev.templates, [key]: defaults[key] || '' }
    }));
    showToast('Template reset to default');
  };

  const addCoachContact = (contact: Omit<CoachContact, 'id'>) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const name = contact.name.trim();
    const team = (contact.team || '').trim();
    const phone = formatPhoneInput(contact.phone);
    if (!name || !phone) {
      showToast('Enter a coach name and phone number');
      return;
    }
    setAppState((prev) => {
      const existing = prev.coachContacts || [];
      if (existing.length >= 100) return prev;
      const entry: CoachContact = {
        id: uid('coach'),
        name,
        ...(team ? { team } : {}),
        phone
      };
      return { ...prev, coachContacts: [...existing, entry] };
    });
    showToast('Coach contact added');
  };

  const updateCoachContact = (updated: CoachContact) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const name = updated.name.trim();
    const team = (updated.team || '').trim();
    const phone = formatPhoneInput(updated.phone);
    if (!name || !phone) {
      showToast('Enter a coach name and phone number');
      return;
    }
    setAppState((prev) => ({
      ...prev,
      coachContacts: (prev.coachContacts || []).map((c) =>
        c.id === updated.id ? { id: c.id, name, ...(team ? { team } : {}), phone } : c
      )
    }));
    showToast('Coach contact updated');
  };

  const deleteCoachContact = (id: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    setAppState((prev) => ({
      ...prev,
      coachContacts: (prev.coachContacts || []).filter((c) => c.id !== id)
    }));
    showToast('Coach contact removed');
  };

  const downloadBackupJson = () => {
    const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jtt-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON downloaded');
  };

  const handleJsonBackupUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (isViewOnlyMode) {
      e.target.value = '';
      return showToast('View-Only Mode is active');
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.teams) || parsed.teams.length === 0) {
          setSettingsFileError('Invalid .json backup file. Missing teams data.');
          return;
        }
        const uploaded = normalizeState(parsed);
        let next = uploaded;
        if (cloudUser && !isWorkspaceOwner) {
          const uploadedById = new Map(uploaded.teams.map((t) => [t.id, t]));
          const mergedTeams = appStateRef.current.teams.map((t) => uploadedById.get(t.id) || t);
          uploaded.teams.forEach((t) => {
            if (!mergedTeams.some((existing) => existing.id === t.id)) {
              mergedTeams.push(t);
            }
          });
          next = {
            ...uploaded,
            teams: mergedTeams,
            activeTeamId: mergedTeams.some((t) => t.id === uploaded.activeTeamId)
              ? uploaded.activeTeamId
              : mergedTeams[0].id
          };
        }
        clearAllScoreDrafts();
        forceImmediatePushRef.current = true;
        setAppState(next);
        setSessionLoggedTeamIds(new Set());
        setSwapSource(null);
        setActiveSlotPicker(null);
        setActiveScorecardCourtId(null);
        setOpenCourtMenuId(null);
        setSettingsFileError('');
        showToast(
          cloudUser
            ? `Backup loaded & synced (${next.teams.length} team${next.teams.length === 1 ? '' : 's'})`
            : `Backup loaded (${next.teams.length} team${next.teams.length === 1 ? '' : 's'})`
        );
      } catch {
        setSettingsFileError('Invalid .json backup file. Please choose a valid JTT backup.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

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
  if (pendingCount > 0) {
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

  const handleCheckForUpdates = async () => {
    const result = await checkForUpdates();
    if (result === 'update_found') {
      showToast('Update ready to install', {
        label: 'Update',
        onClick: () => {
          void applyUpdate();
        }
      });
    } else if (result === 'offline') {
      showToast('Offline — reconnect to check for updates');
    } else if (result === 'unsupported') {
      showToast('Updates check automatically in this browser');
    } else {
      showToast('You are on the latest version');
    }
  };

  const formatTeamNames = (names: string[]) => {
    if (names.length <= 1) return names[0] || '';
    if (names.length === 2) return `${names[0]} & ${names[1]}`;
    return `${names[0]}, ${names[1]} +${names.length - 2} more`;
  };

  const totalDeletedMatches = appState.teams.reduce(
    (sum, t) => sum + (t.deletedHistory?.length || 0),
    0
  );
  const totalMissingPhones = missingPhoneTeamStats.reduce((sum, s) => sum + s.missingPhoneCount, 0);
  const hasLocalOnlyBackupNeed =
    isAuthReady &&
    !cloudUser &&
    appState.teams.some(
      (t) =>
        (t.history?.length || 0) > 0 ||
        t.players.some((p) => getPlayerPhones(p).length > 0)
    );

  const appNotifications: AppNotification[] = [];

  // 1. High-Priority Alerts (Action Needed — lights up bell dot)
  if (updateAvailable) {
    appNotifications.push({
      id: 'app-update',
      group: 'priority',
      title: 'App Update Available',
      message: 'A newer version of JTT Lineup Builder is ready. Update now to load the latest changes.',
      tone: 'accent',
      badge: 'New',
      actionLabel: isUpdatingApp ? 'Updating...' : 'Update Now',
      isActionBusy: isUpdatingApp,
      onAction: () => {
        void applyUpdate();
      }
    });
  }
  if (!isOnline) {
    appNotifications.push({
      id: 'offline-mode',
      group: 'priority',
      title: 'Offline Mode',
      message: 'Changes are saved on this device and will sync automatically once you reconnect.',
      tone: 'amber',
      badge: 'Offline'
    });
  }
  if (requestedOutgoingInvites.length > 0) {
    const firstReq = requestedOutgoingInvites[0];
    const who = firstReq.coachName || firstReq.inviteeName || firstReq.coachEmail;
    appNotifications.push({
      id: 'co-coach-approvals',
      group: 'priority',
      title:
        requestedOutgoingInvites.length === 1
          ? `Co-Coach Approval: ${who}`
          : `${requestedOutgoingInvites.length} Co-Coach Approvals Needed`,
      message:
        requestedOutgoingInvites.length === 1
          ? `${who} (${firstReq.coachEmail}) requested co-coach access to your JTT teams.`
          : 'Review and approve co-coach access requests in Settings.',
      tone: 'accent',
      badge: 'Approve',
      actionLabel: 'Review & Approve',
      onAction: () => {
        setIsNotificationsOpen(false);
        setSettingsTab('sync');
        setIsSettingsOpen(true);
      }
    });
  }
  if (pendingIncomingInvites.length > 0) {
    const firstPendingInvite = pendingIncomingInvites[0];
    appNotifications.push({
      id: 'co-coach-invites',
      group: 'priority',
      title:
        pendingIncomingInvites.length === 1
          ? `Co-Coach Invite from ${firstPendingInvite.ownerName}`
          : `${pendingIncomingInvites.length} Pending Co-Coach Invites`,
      message:
        pendingIncomingInvites.length === 1
          ? `${firstPendingInvite.ownerName} invited you to co-manage their JTT teams.`
          : 'Confirm your co-coach invites to sync shared rosters, RSVPs, and lineups.',
      tone: 'accent',
      badge: 'Invite',
      actionLabel: 'Review Invite',
      onAction: () => {
        setIsNotificationsOpen(false);
        setDismissedInviteModal(false);
      }
    });
  }
  if (unloggedTeamStats.length > 0) {
    const firstUnlogged = unloggedTeamStats[0];
    const teamList = formatTeamNames(unloggedTeamStats.map((s) => s.team.name));
    appNotifications.push({
      id: 'unlogged-matches',
      group: 'priority',
      title:
        unloggedTeamStats.length === 1
          ? 'Unlogged Match Ready'
          : `${unloggedTeamStats.length} Unlogged Matches`,
      message: `${teamList} ${unloggedTeamStats.length === 1 ? 'has' : 'have'} match results ready to log to History in Reset.`,
      tone: 'accent',
      badge: 'Log',
      actionLabel: 'Review & Log',
      onAction: () => {
        setIsNotificationsOpen(false);
        selectTeam(firstUnlogged.team.id);
        setExportSubTab('scorecard');
        navigateStep(3);
      }
    });
  }
  if (shortfallTeamStats.length > 0) {
    const firstShort = shortfallTeamStats[0];
    const teamList = formatTeamNames(shortfallTeamStats.map((s) => s.team.name));
    appNotifications.push({
      id: 'roster-shortfall',
      group: 'priority',
      title:
        shortfallTeamStats.length === 1
          ? 'Roster Short for Match'
          : `${shortfallTeamStats.length} Teams Short on Players`,
      message:
        shortfallTeamStats.length === 1
          ? `${firstShort.team.name} has ${firstShort.inCount} IN (${firstShort.pendingCount} ?), below the ${firstShort.playableMinPlayers}-player minimum.`
          : `${teamList} don't have enough available players to cover all matches.`,
      tone: 'amber',
      badge: 'Short',
      actionLabel: 'Open Check-In',
      onAction: () => {
        setIsNotificationsOpen(false);
        selectTeam(firstShort.team.id);
        setCheckInSubTab('players');
        navigateStep(1);
      }
    });
  }

  const urgentPendingTeams = pendingCheckInTeamStats
    .map((s) => ({
      ...s,
      daysUntil: getDaysUntilMatch(s.team.matchInfo.date, currentNow),
      matchPassed: hasMatchTimePassed(s.team.matchInfo, currentNow)
    }))
    .filter((s) => !s.matchPassed && s.daysUntil !== null && s.daysUntil >= 0 && s.daysUntil <= 2);
  const urgentPendingTeamIds = new Set(urgentPendingTeams.map((s) => s.team.id));
  const quietPendingTeams = pendingCheckInTeamStats.filter((s) => !urgentPendingTeamIds.has(s.team.id));

  const urgentOpenSpotTeams = openSpotTeamStats
    .map((s) => ({
      ...s,
      daysUntil: getDaysUntilMatch(s.team.matchInfo.date, currentNow),
      matchPassed: hasMatchTimePassed(s.team.matchInfo, currentNow)
    }))
    .filter((s) => !s.matchPassed && s.daysUntil !== null && s.daysUntil >= 0 && s.daysUntil <= 2);
  const urgentOpenSpotTeamIds = new Set(urgentOpenSpotTeams.map((s) => s.team.id));
  const quietOpenSpotTeams = openSpotTeamStats.filter((s) => !urgentOpenSpotTeamIds.has(s.team.id));

  const unloggedTeamIds = new Set(unloggedTeamStats.map((s) => s.team.id));
  const pastDueTeams = appState.teams
    .map((t) => {
      const daysUntil = getDaysUntilMatch(t.matchInfo.date, currentNow);
      const matchPassed = hasMatchTimePassed(t.matchInfo, currentNow);
      const nonDefaulted = t.courts.filter((c) => !c.isDefaulted);
      const filled = nonDefaulted.reduce((sum, c) => sum + c.slots.filter(Boolean).length, 0);
      return { team: t, daysUntil, matchPassed, filled };
    })
    .filter(
      (s) =>
        s.matchPassed &&
        s.daysUntil !== null &&
        s.daysUntil >= -14 &&
        s.filled > 0 &&
        !sessionLoggedTeamIds.has(s.team.id) &&
        !unloggedTeamIds.has(s.team.id)
    );

  const formatUrgencyBadge = (daysUntil: number | null): string => {
    if (daysUntil === 0) return 'Today';
    if (daysUntil === 1) return 'Tomorrow';
    return 'Soon';
  };

  if (urgentOpenSpotTeams.length > 0) {
    const first = urgentOpenSpotTeams[0];
    const urgentSlots = urgentOpenSpotTeams.reduce((sum, s) => sum + s.openSlots, 0);
    const badge = formatUrgencyBadge(first.daysUntil);
    const whenText =
      first.daysUntil === 0 ? 'today' : first.daysUntil === 1 ? 'tomorrow' : `on ${first.team.matchInfo.date}`;
    appNotifications.push({
      id: 'urgent-open-lineup',
      group: 'priority',
      title:
        urgentSlots === 1 ? 'Urgent: 1 Open Lineup Spot' : `Urgent: ${urgentSlots} Open Lineup Spots`,
      message:
        urgentOpenSpotTeams.length === 1
          ? `${first.team.name} plays ${whenText} with ${first.openSlots} open court ${first.openSlots === 1 ? 'spot' : 'spots'}.`
          : `${formatTeamNames(urgentOpenSpotTeams.map((s) => s.team.name))} have upcoming matches with open court spots.`,
      tone: 'amber',
      badge,
      actionLabel: 'Fill Lineup',
      onAction: () => {
        setIsNotificationsOpen(false);
        selectTeam(first.team.id);
        navigateStep(2);
      }
    });
  }

  if (urgentPendingTeams.length > 0) {
    const first = urgentPendingTeams[0];
    const urgentPending = urgentPendingTeams.reduce((sum, s) => sum + s.pendingCount, 0);
    const badge = formatUrgencyBadge(first.daysUntil);
    const whenText =
      first.daysUntil === 0 ? 'today' : first.daysUntil === 1 ? 'tomorrow' : `on ${first.team.matchInfo.date}`;
    appNotifications.push({
      id: 'urgent-pending-rsvps',
      group: 'priority',
      title:
        urgentPending === 1 ? 'Urgent: 1 Unconfirmed Player' : `Urgent: ${urgentPending} Unconfirmed Players`,
      message:
        urgentPendingTeams.length === 1
          ? `${first.team.name} plays ${whenText} and still has ${first.pendingCount} pending ${first.pendingCount === 1 ? 'RSVP' : 'RSVPs'}.`
          : `${formatTeamNames(urgentPendingTeams.map((s) => s.team.name))} have upcoming matches with unanswered RSVPs.`,
      tone: 'amber',
      badge,
      actionLabel: 'Follow Up',
      onAction: () => {
        setIsNotificationsOpen(false);
        selectTeam(first.team.id);
        setCheckInSubTab('messages');
        setCheckInTextMode('followup');
        navigateStep(1);
      }
    });
  }

  if (pastDueTeams.length > 0) {
    const first = pastDueTeams[0];
    appNotifications.push({
      id: 'past-due-match',
      group: 'priority',
      title:
        pastDueTeams.length === 1
          ? 'Matchday Passed — Ready to Reset'
          : `${pastDueTeams.length} Past Matches to Log`,
      message:
        pastDueTeams.length === 1
          ? `${first.team.name} (${first.team.matchInfo.date}) passed — log results and reset.`
          : `${formatTeamNames(pastDueTeams.map((s) => s.team.name))} have past matches to log and reset.`,
      tone: 'amber',
      badge: 'Overdue',
      actionLabel: 'Review & Reset',
      onAction: () => {
        setIsNotificationsOpen(false);
        selectTeam(first.team.id);
        navigateStep(0);
      }
    });
  }

  // 2. Quiet Operational Reminders (No dot indicator)
  if (quietOpenSpotTeams.length > 0) {
    const firstOpen = quietOpenSpotTeams[0];
    const quietOpenSlots = quietOpenSpotTeams.reduce((sum, s) => sum + s.openSlots, 0);
    const teamList = formatTeamNames(quietOpenSpotTeams.map((s) => s.team.name));
    appNotifications.push({
      id: 'open-lineup-spots',
      group: 'reminder',
      title:
        quietOpenSlots === 1 ? '1 Open Lineup Spot' : `${quietOpenSlots} Open Lineup Spots`,
      message:
        quietOpenSpotTeams.length === 1
          ? `${firstOpen.team.name} still has ${firstOpen.openSlots} open court ${firstOpen.openSlots === 1 ? 'spot' : 'spots'} to assign.`
          : `Across ${teamList} — fill remaining court spots before matchday.`,
      tone: 'neutral',
      actionLabel: 'Open Lineup',
      onAction: () => {
        setIsNotificationsOpen(false);
        selectTeam(firstOpen.team.id);
        navigateStep(2);
      }
    });
  }
  if (quietPendingTeams.length > 0) {
    const firstPending = quietPendingTeams[0];
    const quietPendingCount = quietPendingTeams.reduce((sum, s) => sum + s.pendingCount, 0);
    const teamList = formatTeamNames(quietPendingTeams.map((s) => s.team.name));
    appNotifications.push({
      id: 'pending-checkins',
      group: 'reminder',
      title:
        quietPendingCount === 1
          ? '1 Pending Check-In'
          : `${quietPendingCount} Pending Check-Ins`,
      message: `Still marked ? in ${teamList}. Send a quick follow-up.`,
      tone: 'neutral',
      actionLabel: 'Follow Up',
      onAction: () => {
        setIsNotificationsOpen(false);
        selectTeam(firstPending.team.id);
        setCheckInSubTab('messages');
        setCheckInTextMode('followup');
        navigateStep(1);
      }
    });
  }
  if (missingPhoneTeamStats.length > 0) {
    const firstMissing = missingPhoneTeamStats[0];
    const teamList = formatTeamNames(missingPhoneTeamStats.map((s) => s.team.name));
    appNotifications.push({
      id: 'missing-phones',
      group: 'reminder',
      title:
        totalMissingPhones === 1
          ? '1 Missing Contact Number'
          : `${totalMissingPhones} Missing Contact Numbers`,
      message: `Some active players in ${teamList} have no phone saved.`,
      tone: 'neutral',
      actionLabel: 'Add Phones',
      onAction: () => {
        setIsNotificationsOpen(false);
        selectTeam(firstMissing.team.id);
        openSettingsModal('roster');
      }
    });
  }
  if (totalDeletedMatches > 0) {
    appNotifications.push({
      id: 'recently-deleted',
      group: 'reminder',
      title: 'Recently Deleted Matches',
      message: `${totalDeletedMatches} deleted ${totalDeletedMatches === 1 ? 'match' : 'matches'} can be restored in History for 30 days.`,
      tone: 'neutral',
      actionLabel: 'View History',
      onAction: () => {
        setIsNotificationsOpen(false);
        setExportSubTab('history');
        navigateStep(3);
      }
    });
  }
  if (hasLocalOnlyBackupNeed) {
    appNotifications.push({
      id: 'local-backup-nudge',
      group: 'reminder',
      title: 'Local-Only Storage',
      message: 'Saved on this device only. Export a backup or sign in with Google to sync.',
      tone: 'neutral',
      actionLabel: 'Open Backups',
      onAction: () => {
        setIsNotificationsOpen(false);
        openSettingsModal('backup');
      }
    });
  }

  const unreadRsvpActivityCount = rsvpActivity.filter((item) => item.unread).length;

  const hasUnreadNotificationDot =
    updateAvailable ||
    unreadRsvpActivityCount > 0 ||
    (!isOnline && !seenNotificationIds.has('offline-mode')) ||
    (pendingIncomingInvites.length > 0 && !seenNotificationIds.has('co-coach-invites')) ||
    (unloggedTeamStats.length > 0 && !seenNotificationIds.has('unlogged-matches')) ||
    (shortfallTeamStats.length > 0 && !seenNotificationIds.has('roster-shortfall')) ||
    (urgentOpenSpotTeams.length > 0 && !seenNotificationIds.has('urgent-open-lineup')) ||
    (urgentPendingTeams.length > 0 && !seenNotificationIds.has('urgent-pending-rsvps')) ||
    (pastDueTeams.length > 0 && !seenNotificationIds.has('past-due-match'));

  const openNotificationsModal = () => {
    setIsNotificationsOpen(true);
    setNotificationSupport(getNotificationSupportInfo());
    setRsvpActivity((prev) =>
      prev.some((item) => item.unread) ? prev.map((item) => ({ ...item, unread: false })) : prev
    );
    setSeenNotificationIds((prev) => {
      const next = new Set(prev);
      if (!isOnline) next.add('offline-mode');
      if (pendingIncomingInvites.length > 0) next.add('co-coach-invites');
      if (unloggedTeamStats.length > 0) next.add('unlogged-matches');
      if (shortfallTeamStats.length > 0) next.add('roster-shortfall');
      if (urgentOpenSpotTeams.length > 0) next.add('urgent-open-lineup');
      if (urgentPendingTeams.length > 0) next.add('urgent-pending-rsvps');
      if (pastDueTeams.length > 0) next.add('past-due-match');
      return next;
    });
  };

  // Keep this device's FCM Web Push token & alert toggles synced in Firestore for locked-phone alerts
  useEffect(() => {
    if (
      !cloudUser ||
      !cloudUser.emailVerified ||
      !cloudUser.email ||
      !effectiveWorkspaceOwnerId ||
      !notificationPrefs.enabled ||
      notificationSupport.permission !== 'granted'
    ) {
      setIsBackgroundPushReady(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const { registerFcmDeviceToken } = await loadPushMessaging();
        const res = await registerFcmDeviceToken({
          userId: cloudUser.uid,
          userEmail: cloudUser.email!,
          workspaceOwnerId: effectiveWorkspaceOwnerId,
          prefs: notificationPrefs
        });
        if (!cancelled) {
          setIsBackgroundPushReady(res.ok);
        }
      } catch {
        if (!cancelled) setIsBackgroundPushReady(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    cloudUser?.uid,
    cloudUser?.email,
    cloudUser?.emailVerified,
    effectiveWorkspaceOwnerId,
    notificationPrefs.enabled,
    notificationPrefs.rsvpUpdates,
    notificationPrefs.lineupDrops,
    notificationPrefs.urgentReminders,
    notificationSupport.permission
  ]);

  const handleEnablePushNotifications = async () => {
    const perm = await requestBrowserNotificationPermission();
    setNotificationSupport(getNotificationSupportInfo());
    if (perm === 'granted') {
      const nextPrefs: NotificationPrefs = { ...notificationPrefsRef.current, enabled: true };
      setNotificationPrefs(nextPrefs);
      if (cloudUser?.emailVerified && cloudUser.email && effectiveWorkspaceOwnerId) {
        try {
          const { registerFcmDeviceToken } = await loadPushMessaging();
          const res = await registerFcmDeviceToken({
            userId: cloudUser.uid,
            userEmail: cloudUser.email,
            workspaceOwnerId: effectiveWorkspaceOwnerId,
            prefs: nextPrefs
          });
          setIsBackgroundPushReady(res.ok);
          showToast(res.ok ? 'Locked-phone & live alerts enabled' : 'Device alerts enabled');
        } catch {
          showToast('Device alerts enabled');
        }
      } else {
        showToast('Device alerts enabled');
      }
    } else if (perm === 'denied') {
      setNotificationPrefs((prev) => ({ ...prev, enabled: false }));
      setIsBackgroundPushReady(false);
      showToast('Blocked in browser settings — allow notifications to enable');
    } else {
      showToast('Notification permission not granted');
    }
  };

  const handleDisablePushNotifications = () => {
    setNotificationPrefs((prev) => ({ ...prev, enabled: false }));
    setIsBackgroundPushReady(false);
    void loadPushMessaging()
      .then(({ unregisterFcmDeviceToken }) => unregisterFcmDeviceToken(cloudUser?.uid))
      .catch(() => undefined);
    showToast('Device alerts turned off');
  };

  const handleUpdateNotificationPrefs = (patch: Partial<NotificationPrefs>) => {
    setNotificationPrefs((prev) => ({ ...prev, ...patch }));
  };

  const handleSendTestNotification = async () => {
    const sent = await sendLocalPushNotification({
      title: `JTT Lineup Alerts Active (${activeTeam.name})`,
      body: 'Alerts for RSVPs, lineup drops, and notes will appear here.',
      tag: 'jtt-test-alert',
      teamId: activeTeam.id,
      step: 1,
      checkInSubTab: 'players'
    });
    showToast(sent ? 'Test alert sent' : 'Could not send alert — check browser permissions');
  };

  const handleOpenActivityItem = (item: RsvpActivityItem) => {
    setIsNotificationsOpen(false);
    if (appState.teams.some((t) => t.id === item.teamId)) {
      selectTeam(item.teamId);
    }
    if (item.checkInSubTab) {
      setCheckInSubTab(item.checkInSubTab);
    }
    navigateStep(item.targetStep);
  };

  // Handle taps on native OS notifications (via public/sw-notifications.js)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; teamId?: string; step?: StepId; checkInSubTab?: CheckInSubTab }
        | undefined;
      if (!data || data.type !== 'JTT_NOTIFICATION_CLICK') return;
      if (data.teamId && appStateRef.current.teams.some((t) => t.id === data.teamId)) {
        setAppState((prev) =>
          prev.activeTeamId === data.teamId ? prev : { ...prev, activeTeamId: data.teamId! }
        );
      }
      if (data.checkInSubTab) {
        setCheckInSubTab(data.checkInSubTab);
      }
      if (typeof data.step === 'number') {
        setCurrentStep(data.step);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  // Once-per-day urgent match-day push reminder when an upcoming match has critical open tasks
  const urgentReminderSummary = (() => {
    if (urgentOpenSpotTeams.length > 0) {
      const first = urgentOpenSpotTeams[0];
      const when = first.daysUntil === 0 ? 'today' : first.daysUntil === 1 ? 'tomorrow' : `on ${first.team.matchInfo.date}`;
      return {
        key: `urgent-open-${first.team.id}-${first.team.matchInfo.date}`,
        title: `Lineup needed — ${first.team.name}`,
        body: `Match ${when} still has ${first.openSlots} open court ${first.openSlots === 1 ? 'spot' : 'spots'}.`,
        teamId: first.team.id,
        step: 2 as StepId
      };
    }
    if (urgentPendingTeams.length > 0) {
      const first = urgentPendingTeams[0];
      const when = first.daysUntil === 0 ? 'today' : first.daysUntil === 1 ? 'tomorrow' : `on ${first.team.matchInfo.date}`;
      return {
        key: `urgent-rsvp-${first.team.id}-${first.team.matchInfo.date}`,
        title: `Pending RSVPs — ${first.team.name}`,
        body: `Match ${when} still has ${first.pendingCount} unconfirmed ${first.pendingCount === 1 ? 'player' : 'players'}.`,
        teamId: first.team.id,
        step: 1 as StepId,
        checkInSubTab: 'messages' as CheckInSubTab
      };
    }
    if (pastDueTeams.length > 0) {
      const first = pastDueTeams[0];
      return {
        key: `past-due-${first.team.id}-${first.team.matchInfo.date}`,
        title: `Log & reset ${first.team.name}`,
        body: `${first.team.matchInfo.date} match has passed — log results to History and reset for next week.`,
        teamId: first.team.id,
        step: 0 as StepId
      };
    }
    return null;
  })();

  const urgentReminderKey = urgentReminderSummary?.key || '';
  useEffect(() => {
    if (!urgentReminderSummary || !urgentReminderKey) return;
    if (!notificationPrefs.enabled || !notificationPrefs.urgentReminders) return;
    if (notificationSupport.permission !== 'granted') return;
    if (hasSentUrgentReminderToday(urgentReminderKey)) return;

    markUrgentReminderSentToday(urgentReminderKey);
    void sendLocalPushNotification({
      title: urgentReminderSummary.title,
      body: urgentReminderSummary.body,
      tag: urgentReminderKey,
      teamId: urgentReminderSummary.teamId,
      step: urgentReminderSummary.step,
      checkInSubTab: urgentReminderSummary.checkInSubTab
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urgentReminderKey, notificationPrefs.enabled, notificationPrefs.urgentReminders, notificationSupport.permission]);

  if (fatalCloudError) {
    throw fatalCloudError;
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
        isViewOnlyMode={isViewOnlyMode}
        hasUnreadNotificationDot={hasUnreadNotificationDot}
        notificationsCount={appNotifications.length}
        openNotificationsModal={openNotificationsModal}
        openSettingsModal={openSettingsModal}
        onOpenJttGuide={() => setIsJttGuideOpen(true)}
        isDarkMode={isDarkMode}
        theme={theme}
      />
      <MobileLandscapeRail
        currentStep={currentStep}
        navigateStep={navigateStep}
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
              {isViewOnlyMode && (
                <button
                  type="button"
                  onClick={() => openSettingsModal('hub')}
                  aria-label="View-Only Mode is active. Open Settings to unlock."
                  className="min-h-[44px] px-3 py-1 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-700 dark:text-amber-300 text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap transition"
                >
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">View-Only</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsJttGuideOpen(true)}
                aria-label="JTT Guide & Weekly Checklist"
                className={`w-11 h-11 rounded-full border flex items-center justify-center transition active:scale-95 ${
                  isDarkMode
                    ? 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                    : 'bg-white hover:bg-slate-50 border-slate-200/90 text-slate-700 shadow-2xs'
                }`}
              >
                <HelpCircle className="w-[19px] h-[19px]" />
              </button>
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
              {isViewOnlyMode && (
                <button
                  type="button"
                  onClick={() => openSettingsModal('hub')}
                  aria-label="View-Only Mode is active. Open Settings to unlock."
                  className="h-9 px-2.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-700 dark:text-amber-300 text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap transition"
                >
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>View-Only</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsJttGuideOpen(true)}
                aria-label="JTT Guide & Weekly Checklist"
                className={`w-9 h-9 rounded-full border flex items-center justify-center transition active:scale-95 ${
                  isDarkMode
                    ? 'bg-[#0F1B2E] border-slate-800 text-slate-200 hover:bg-[#132238]'
                    : 'bg-white border-slate-200/90 text-slate-700 shadow-2xs hover:bg-slate-50'
                }`}
              >
                <HelpCircle className="w-4 h-4" />
              </button>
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
                  if (isViewOnlyMode) {
                    showToast('View-Only Mode is active');
                    return;
                  }
                  if (isActiveLineupLocked) {
                    showToast('Lineup is locked — unlock on the Lineup tab to edit');
                    return;
                  }
                  setActiveSlotPicker({ courtId, slotIdx });
                }}
                onOpenCourtScorecard={(courtId) => setActiveScorecardCourtId(courtId)}
                isDarkMode={isDarkMode}
                theme={theme}
                ui={ui}
              />
            )}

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
                isViewOnlyMode={isViewOnlyMode}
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
                  setCheckInSubTab('details');
                  navigateStep(1);
                }}
                onOpenLineup={() => navigateStep(2)}
                isViewOnlyMode={isViewOnlyMode}
                showToast={showToast}
                isDarkMode={isDarkMode}
                theme={theme}
                ui={ui}
              />
            )}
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
            isViewOnlyMode={isViewOnlyMode}
            setIsViewOnlyMode={setIsViewOnlyMode}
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
              setCheckInSubTab(mode);
              navigateStep(1);
            }}
            onGoLineup={() => navigateStep(2)}
            onGoShareOrScore={(subTab) => {
              setExportSubTab(subTab);
              navigateStep(3);
            }}
            onGoLogOrReset={openResetConfirmModal}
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
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={`fixed bottom-[calc(6.25rem+max(1.25rem,env(safe-area-inset-bottom)))] lg:bottom-6 phone-landscape:bottom-3 left-1/2 phone-landscape:left-[calc(50%+2rem)] lg:left-[calc(50%+7rem)] xl:left-[calc(50%+8rem)] -translate-x-1/2 z-[60] ${
            toastAction ? 'pl-4 pr-2 py-1.5 border-2' : 'px-4 py-2.5 border border-white/20'
          } rounded-full text-sm font-extrabold shadow-2xl max-w-[calc(100vw-2rem)] flex items-center gap-3`}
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
      )}
    </div>
  );
}
