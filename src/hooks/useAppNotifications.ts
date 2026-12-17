import type { User } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { AppNotification } from '../components/NotificationsModal';
import type {
  AppState,
  CheckInSubTab,
  CheckInTextMode,
  ExportSubTab,
  MatchHistoryEntry,
  SettingsTab,
  StepId,
  Team
} from '../types';
import type { CoachInviteRecord } from '../utils/cloudSync';
import {
  getDaysUntilMatch,
  getNotificationSupportInfo,
  hasMatchTimePassed,
  hasSentUrgentReminderToday,
  markUrgentReminderSentToday,
  readNotificationPrefs,
  readSeenNotificationIds,
  requestBrowserNotificationPermission,
  sendLocalPushNotification,
  writeNotificationPrefs,
  writeSeenNotificationIds,
  type NotificationPrefs,
  type NotificationSupportInfo,
  type RsvpActivityItem
} from '../utils/notifications';
import { hasAssignedMatchplayPlayers } from '../utils/practicePools';
import { CLUB_PRACTICE_TEAM_ID } from '../utils/storage';
import {
  computeScorecardTotals,
  findRecentMatchLoggedByOtherCoach,
  formatShortLoggedAge,
  getPlayerPhones,
  getShortCoachName,
  getTeamCoverageMetrics,
  isTeamInPracticeMode
} from '../utils/teamHelpers';
import { useAppUpdate } from './useAppUpdate';
import { loadPushMessaging, type ToastAction } from './useCloudSync';
import { useOnlineStatus } from './useOnlineStatus';

const formatTeamNames = (names: string[]) => {
  if (names.length <= 1) return names[0] || '';
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names[0]}, ${names[1]} +${names.length - 2} more`;
};

const formatUrgencyBadge = (daysUntil: number | null): string => {
  if (daysUntil === 0) return 'Today';
  if (daysUntil === 1) return 'Tomorrow';
  return 'Soon';
};

interface UseAppNotificationsParams {
  appState: AppState;
  appStateRef: MutableRefObject<AppState>;
  setAppState: Dispatch<SetStateAction<AppState>>;
  activeTeam: Team;
  sessionLoggedTeamIds: Set<string>;
  cloudUser: User | null;
  isAuthReady: boolean;
  effectiveWorkspaceOwnerId: string | null;
  isWorkspaceOwner: boolean;
  pendingIncomingInvites: CoachInviteRecord[];
  requestedOutgoingInvites: CoachInviteRecord[];
  rsvpActivity: RsvpActivityItem[];
  setRsvpActivity: Dispatch<SetStateAction<RsvpActivityItem[]>>;
  showToast: (msg: string, action?: ToastAction) => void;
  selectTeam: (teamId: string) => void;
  navigateStep: (step: StepId) => void;
  setCurrentStep: Dispatch<SetStateAction<StepId>>;
  setCheckInSubTab: Dispatch<SetStateAction<CheckInSubTab>>;
  setCheckInTextMode: Dispatch<SetStateAction<CheckInTextMode>>;
  setExportSubTab: Dispatch<SetStateAction<ExportSubTab>>;
  setSettingsTab: Dispatch<SetStateAction<SettingsTab>>;
  setIsSettingsOpen: Dispatch<SetStateAction<boolean>>;
  openSettingsModal: (tab?: SettingsTab) => void;
  setDismissedInviteModal: Dispatch<SetStateAction<boolean>>;
  onOpenMatchDayInfo?: () => void;
}

export function useAppNotifications({
  appState,
  appStateRef,
  setAppState,
  activeTeam,
  sessionLoggedTeamIds,
  cloudUser,
  isAuthReady,
  effectiveWorkspaceOwnerId,
  isWorkspaceOwner,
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
  onOpenMatchDayInfo
}: UseAppNotificationsParams) {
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
  const [seenNotificationIds, setSeenNotificationIds] = useState<Set<string>>(() =>
    readSeenNotificationIds()
  );
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>(() =>
    readNotificationPrefs()
  );
  const [notificationSupport, setNotificationSupport] = useState<NotificationSupportInfo>(() =>
    getNotificationSupportInfo()
  );
  const [isBackgroundPushReady, setIsBackgroundPushReady] = useState(false);
  const [clockTickMs, setClockTickMs] = useState<number>(() => Date.now());

  const notificationPrefsRef = useRef<NotificationPrefs>(notificationPrefs);
  notificationPrefsRef.current = notificationPrefs;
  const wasOfflineRef = useRef(false);
  const wasUpdateAvailableRef = useRef(false);
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  useEffect(() => {
    writeNotificationPrefs(notificationPrefs);
  }, [notificationPrefs]);

  useEffect(() => {
    writeSeenNotificationIds(seenNotificationIds);
  }, [seenNotificationIds]);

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
        showToastRef.current('Back online — syncing changes');
      }
    }
  }, [isOnline]);

  useEffect(() => {
    if (updateAvailable && !wasUpdateAvailableRef.current) {
      wasUpdateAvailableRef.current = true;
      showToastRef.current('New app update ready', {
        label: 'Update',
        onClick: () => {
          void applyUpdate();
        }
      });
    }
  }, [updateAvailable, applyUpdate]);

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

  const isPracticeMode = Boolean(appState.practiceMode);
  const notificationTeams = isPracticeMode
    ? appState.practiceSession
      ? [appState.practiceSession]
      : []
    : appState.teams;

  const navigateToNotificationTeam = (teamId: string) => {
    if (teamId === CLUB_PRACTICE_TEAM_ID) {
      setAppState((prev) => (prev.practiceMode ? prev : { ...prev, practiceMode: true }));
      return;
    }
    if (appStateRef.current.teams.some((t) => t.id === teamId)) {
      setAppState((prev) => ({
        ...prev,
        practiceMode: false,
        activeTeamId: teamId
      }));
      selectTeam(teamId);
    }
  };

  const teamNotificationStats = notificationTeams.map((t) => {
    const isOffseason = t.seasonStatus === 'offseason';
    const isPractice = isTeamInPracticeMode(t);
    const practiceHasLineup = isPractice ? hasAssignedMatchplayPlayers(t) : true;
    const cov = getTeamCoverageMetrics(t);
    const tScoreTotals = computeScorecardTotals(t);
    const matchHasPassed = hasMatchTimePassed(t.matchInfo, currentNow);
    const isAwayReady =
      (t.matchInfo.homeAway || 'Home') === 'Away' &&
      cov.totalSlots > 0 &&
      cov.filledSlots === cov.totalSlots;
    const isUnlogged =
      !isOffseason &&
      !isPractice &&
      matchHasPassed &&
      !sessionLoggedTeamIds.has(t.id) &&
      (tScoreTotals.hasAnyScore || isAwayReady);
    const isShortPlayers = isOffseason
      ? false
      : isPractice
        ? t.players.length > 0 && cov.inCount + cov.pendingCount < 2
        : cov.isRosterShortPotential;
    const playableMinPlayers = isPractice ? 2 : cov.playableMinPlayers;
    const openSlots = isOffseason || (isPractice && !practiceHasLineup) ? 0 : cov.openSlots;
    const missingPhoneCount = isOffseason
      ? 0
      : t.players.filter((p) => p.status !== 'out' && getPlayerPhones(p).length === 0).length;

    return {
      team: t,
      inCount: cov.inCount,
      pendingCount: isOffseason ? 0 : cov.pendingCount,
      totalSlots: cov.totalSlots,
      playableMinPlayers,
      filledSlots: cov.filledSlots,
      openSlots,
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
  const otherCoachLoggedTeams = isPracticeMode
    ? []
    : appState.teams
        .map((t) => {
          const entry = findRecentMatchLoggedByOtherCoach(t, cloudUser?.uid, clockTickMs);
          return entry ? { team: t, entry } : null;
        })
        .filter((item): item is { team: Team; entry: MatchHistoryEntry } => Boolean(item));
  const otherCoachLoggedSeenId =
    otherCoachLoggedTeams.length > 0
      ? `coach-logged:${otherCoachLoggedTeams
          .map((s) => `${s.team.id}:${s.entry.id}`)
          .sort()
          .join('|')}`
      : '';

  const totalDeletedMatches = isPracticeMode
    ? 0
    : appState.teams.reduce((sum, t) => sum + (t.deletedHistory?.length || 0), 0);
  const totalMissingPhones = missingPhoneTeamStats.reduce((sum, s) => sum + s.missingPhoneCount, 0);
  const hasLocalOnlyBackupNeed =
    isAuthReady &&
    !cloudUser &&
    appState.teams.some(
      (t) =>
        (t.history?.length || 0) > 0 ||
        t.players.some((p) => getPlayerPhones(p).length > 0)
    );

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
  const pastDueTeams = (isPracticeMode ? [] : appState.teams)
    .filter((t) => t.seasonStatus !== 'offseason' && t.seasonStatus !== 'practice')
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

  const appNotifications: AppNotification[] = [];

  // 1. High-Priority Alerts (Action Needed — lights up bell dot)
  if (updateAvailable) {
    appNotifications.push({
      id: 'app-update',
      group: 'priority',
      title: 'App Update Available',
      message: 'A newer version of Court Captain is ready. Update now to load the latest changes.',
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
  if (isWorkspaceOwner && requestedOutgoingInvites.length > 0) {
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
      message: isWorkspaceOwner
        ? `${teamList} ${unloggedTeamStats.length === 1 ? 'has' : 'have'} match results ready to log to History in Reset.`
        : `${teamList} ${unloggedTeamStats.length === 1 ? 'has' : 'have'} match results ready to log to History.`,
      tone: 'accent',
      badge: 'Log',
      actionLabel: 'Review & Log',
      onAction: () => {
        setIsNotificationsOpen(false);
        navigateToNotificationTeam(firstUnlogged.team.id);
        setExportSubTab('scorecard');
        navigateStep(3);
      }
    });
  }
  if (otherCoachLoggedTeams.length > 0) {
    const firstLogged = otherCoachLoggedTeams[0];
    const coachName = getShortCoachName(firstLogged.entry.loggedByName);
    const age = formatShortLoggedAge(firstLogged.entry.loggedAtMs, clockTickMs);
    const scoreTag = firstLogged.entry.result
      ? ` (${firstLogged.entry.result}${firstLogged.entry.scoreSummary ? ` ${firstLogged.entry.scoreSummary}` : ''})`
      : '';
    appNotifications.push({
      id: 'coach-logged-matches',
      group: 'priority',
      title:
        otherCoachLoggedTeams.length === 1
          ? `Match Logged by ${coachName}`
          : `${otherCoachLoggedTeams.length} Matches Logged by Co-Coach`,
      message:
        otherCoachLoggedTeams.length === 1
          ? `${firstLogged.team.name} vs ${firstLogged.entry.opponent || 'Opponent'}${scoreTag}${age ? ` · ${age}` : ''}.`
          : `${formatTeamNames(otherCoachLoggedTeams.map((s) => s.team.name))} had results logged recently.`,
      tone: 'accent',
      badge: 'Logged',
      actionLabel: 'View History',
      onAction: () => {
        setIsNotificationsOpen(false);
        navigateToNotificationTeam(firstLogged.team.id);
        setExportSubTab('history');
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
      actionLabel: isWorkspaceOwner ? 'Open Check-In' : 'View Roster',
      onAction: () => {
        setIsNotificationsOpen(false);
        navigateToNotificationTeam(firstShort.team.id);
        if (isWorkspaceOwner) {
          setCheckInSubTab('players');
          navigateStep(1);
        } else {
          onOpenMatchDayInfo?.();
        }
      }
    });
  }
  if (urgentOpenSpotTeams.length > 0) {
    const first = urgentOpenSpotTeams[0];
    const urgentSlots = urgentOpenSpotTeams.reduce((sum, s) => sum + s.openSlots, 0);
    const badge = formatUrgencyBadge(first.daysUntil);
    const whenText =
      first.daysUntil === 0
        ? 'today'
        : first.daysUntil === 1
          ? 'tomorrow'
          : `on ${first.team.matchInfo.date}`;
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
        navigateToNotificationTeam(first.team.id);
        navigateStep(2);
      }
    });
  }
  if (isWorkspaceOwner && urgentPendingTeams.length > 0) {
    const first = urgentPendingTeams[0];
    const urgentPending = urgentPendingTeams.reduce((sum, s) => sum + s.pendingCount, 0);
    const badge = formatUrgencyBadge(first.daysUntil);
    const whenText =
      first.daysUntil === 0
        ? 'today'
        : first.daysUntil === 1
          ? 'tomorrow'
          : `on ${first.team.matchInfo.date}`;
    appNotifications.push({
      id: 'urgent-pending-rsvps',
      group: 'priority',
      title:
        urgentPending === 1
          ? 'Urgent: 1 Unconfirmed Player'
          : `Urgent: ${urgentPending} Unconfirmed Players`,
      message:
        urgentPendingTeams.length === 1
          ? `${first.team.name} plays ${whenText} and still has ${first.pendingCount} pending ${first.pendingCount === 1 ? 'RSVP' : 'RSVPs'}.`
          : `${formatTeamNames(urgentPendingTeams.map((s) => s.team.name))} have upcoming matches with unanswered RSVPs.`,
      tone: 'amber',
      badge,
      actionLabel: 'Follow Up',
      onAction: () => {
        setIsNotificationsOpen(false);
        navigateToNotificationTeam(first.team.id);
        setCheckInSubTab('messages');
        setCheckInTextMode('followup');
        navigateStep(1);
      }
    });
  }
  if (isWorkspaceOwner && pastDueTeams.length > 0) {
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
        navigateToNotificationTeam(first.team.id);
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
        navigateToNotificationTeam(firstOpen.team.id);
        navigateStep(2);
      }
    });
  }
  if (isWorkspaceOwner && quietPendingTeams.length > 0) {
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
        navigateToNotificationTeam(firstPending.team.id);
        setCheckInSubTab('messages');
        setCheckInTextMode('followup');
        navigateStep(1);
      }
    });
  }
  if (isWorkspaceOwner && missingPhoneTeamStats.length > 0) {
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
        navigateToNotificationTeam(firstMissing.team.id);
        openSettingsModal('roster');
      }
    });
  }
  if (isWorkspaceOwner && totalDeletedMatches > 0) {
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
  if (isWorkspaceOwner && hasLocalOnlyBackupNeed) {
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

  const activePrioritySeenKeys: string[] = [];
  if (!isOnline) activePrioritySeenKeys.push('offline-mode');
  if (isWorkspaceOwner && requestedOutgoingInvites.length > 0) {
    activePrioritySeenKeys.push(
      `co-coach-approvals:${requestedOutgoingInvites
        .map((i) => i.id || i.coachEmail)
        .sort()
        .join('|')}`
    );
  }
  if (pendingIncomingInvites.length > 0) {
    activePrioritySeenKeys.push(
      `co-coach-invites:${pendingIncomingInvites
        .map((i) => i.id || i.ownerName)
        .sort()
        .join('|')}`
    );
  }
  if (unloggedTeamStats.length > 0) {
    activePrioritySeenKeys.push(
      `unlogged-matches:${unloggedTeamStats
        .map((s) => `${s.team.id}:${s.team.matchInfo.date}`)
        .sort()
        .join('|')}`
    );
  }
  if (otherCoachLoggedSeenId) {
    activePrioritySeenKeys.push(otherCoachLoggedSeenId);
  }
  if (shortfallTeamStats.length > 0) {
    activePrioritySeenKeys.push(
      `roster-shortfall:${shortfallTeamStats
        .map((s) => `${s.team.id}:${s.team.matchInfo.date}`)
        .sort()
        .join('|')}`
    );
  }
  if (urgentOpenSpotTeams.length > 0) {
    activePrioritySeenKeys.push(
      `urgent-open-lineup:${urgentOpenSpotTeams
        .map((s) => `${s.team.id}:${s.team.matchInfo.date}`)
        .sort()
        .join('|')}`
    );
  }
  if (isWorkspaceOwner && urgentPendingTeams.length > 0) {
    activePrioritySeenKeys.push(
      `urgent-pending-rsvps:${urgentPendingTeams
        .map((s) => `${s.team.id}:${s.team.matchInfo.date}`)
        .sort()
        .join('|')}`
    );
  }
  if (isWorkspaceOwner && pastDueTeams.length > 0) {
    activePrioritySeenKeys.push(
      `past-due-match:${pastDueTeams
        .map((s) => `${s.team.id}:${s.team.matchInfo.date}`)
        .sort()
        .join('|')}`
    );
  }

  const activePriorityKeysSig = activePrioritySeenKeys.join('||');

  // Prune resolved seen keys once their alert category is no longer active
  useEffect(() => {
    const activePrefixes = new Set(activePrioritySeenKeys.map((k) => k.split(':')[0]));
    const activeExact = new Set(activePrioritySeenKeys);
    setSeenNotificationIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of Array.from(next)) {
        const prefix = id.split(':')[0];
        if (!activePrefixes.has(prefix) || (!activeExact.has(id) && id.includes(':'))) {
          next.delete(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePriorityKeysSig]);

  // If new RSVPs or priority alerts arrive while the Notifications modal is open, mark them read immediately
  useEffect(() => {
    if (!isNotificationsOpen) return;
    setRsvpActivity((prev) =>
      prev.some((item) => item.unread) ? prev.map((item) => ({ ...item, unread: false })) : prev
    );
    if (activePrioritySeenKeys.length > 0) {
      setSeenNotificationIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const key of activePrioritySeenKeys) {
          if (!next.has(key)) {
            next.add(key);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNotificationsOpen, activePriorityKeysSig, rsvpActivity.length]);

  const unreadRsvpActivityCount = rsvpActivity.filter((item) => item.unread).length;
  const totalNotificationCount = appNotifications.length + rsvpActivity.length;

  const hasUnreadNotificationDot =
    updateAvailable ||
    unreadRsvpActivityCount > 0 ||
    activePrioritySeenKeys.some((key) => !seenNotificationIds.has(key));

  const openNotificationsModal = () => {
    setIsNotificationsOpen(true);
    setNotificationSupport(getNotificationSupportInfo());
    setRsvpActivity((prev) =>
      prev.some((item) => item.unread) ? prev.map((item) => ({ ...item, unread: false })) : prev
    );
    setSeenNotificationIds((prev) => {
      const next = new Set(prev);
      for (const key of activePrioritySeenKeys) {
        next.add(key);
      }
      return next;
    });
  };

  // Keep this device's FCM Web Push token & alert toggles synced in Firestore for locked-phone alerts
  const fcmUserUid = cloudUser?.uid ?? null;
  const fcmUserEmail = cloudUser?.email ?? null;
  const fcmUserVerified = Boolean(cloudUser?.emailVerified);
  const prefEnabled = notificationPrefs.enabled;
  const prefRsvpUpdates = notificationPrefs.rsvpUpdates;
  const prefLineupDrops = notificationPrefs.lineupDrops;
  const prefUrgentReminders = notificationPrefs.urgentReminders;

  useEffect(() => {
    if (
      !fcmUserUid ||
      !fcmUserVerified ||
      !fcmUserEmail ||
      !effectiveWorkspaceOwnerId ||
      !prefEnabled ||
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
          userId: fcmUserUid,
          userEmail: fcmUserEmail,
          workspaceOwnerId: effectiveWorkspaceOwnerId,
          prefs: {
            enabled: prefEnabled,
            rsvpUpdates: prefRsvpUpdates,
            lineupDrops: prefLineupDrops,
            urgentReminders: prefUrgentReminders
          }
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
    fcmUserUid,
    fcmUserEmail,
    fcmUserVerified,
    effectiveWorkspaceOwnerId,
    prefEnabled,
    prefRsvpUpdates,
    prefLineupDrops,
    prefUrgentReminders,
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
      title: `Court Captain Alerts Active (${activeTeam.name})`,
      body: 'Alerts for RSVPs, lineup drops, and notes will appear here.',
      tag: 'jtt-test-alert',
      teamId: activeTeam.id,
      step: isWorkspaceOwner ? 1 : 0,
      checkInSubTab: 'players'
    });
    showToast(sent ? 'Test alert sent' : 'Could not send alert — check browser permissions');
  };

  const handleOpenActivityItem = (item: RsvpActivityItem) => {
    setIsNotificationsOpen(false);
    navigateToNotificationTeam(item.teamId);
    if (!isWorkspaceOwner && item.targetStep === 1) {
      onOpenMatchDayInfo?.();
      return;
    }
    if (item.checkInSubTab) {
      setCheckInSubTab(item.checkInSubTab);
    }
    navigateStep(item.targetStep);
  };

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

  // Handle taps on native OS notifications (via public/sw-notifications.js)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; teamId?: string; step?: StepId; checkInSubTab?: CheckInSubTab }
        | undefined;
      if (!data || data.type !== 'JTT_NOTIFICATION_CLICK') return;
      if (data.teamId === CLUB_PRACTICE_TEAM_ID) {
        setAppState((prev) => (prev.practiceMode ? prev : { ...prev, practiceMode: true }));
      } else if (data.teamId && appStateRef.current.teams.some((t) => t.id === data.teamId)) {
        setAppState((prev) => ({
          ...prev,
          practiceMode: false,
          activeTeamId: data.teamId!
        }));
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
  }, [appStateRef, setAppState, setCheckInSubTab, setCurrentStep]);

  // Once-per-day urgent match-day push reminder when an upcoming match has critical open tasks
  const urgentReminderSummary = (() => {
    if (urgentOpenSpotTeams.length > 0) {
      const first = urgentOpenSpotTeams[0];
      const when =
        first.daysUntil === 0
          ? 'today'
          : first.daysUntil === 1
            ? 'tomorrow'
            : `on ${first.team.matchInfo.date}`;
      return {
        key: `urgent-open-${first.team.id}-${first.team.matchInfo.date}`,
        title: `Lineup needed — ${first.team.name}`,
        body: `Match ${when} still has ${first.openSlots} open court ${first.openSlots === 1 ? 'spot' : 'spots'}.`,
        teamId: first.team.id,
        step: 2 as StepId
      };
    }
    if (isWorkspaceOwner && urgentPendingTeams.length > 0) {
      const first = urgentPendingTeams[0];
      const when =
        first.daysUntil === 0
          ? 'today'
          : first.daysUntil === 1
            ? 'tomorrow'
            : `on ${first.team.matchInfo.date}`;
      return {
        key: `urgent-rsvp-${first.team.id}-${first.team.matchInfo.date}`,
        title: `Pending RSVPs — ${first.team.name}`,
        body: `Match ${when} still has ${first.pendingCount} unconfirmed ${first.pendingCount === 1 ? 'player' : 'players'}.`,
        teamId: first.team.id,
        step: 1 as StepId,
        checkInSubTab: 'messages' as CheckInSubTab
      };
    }
    if (isWorkspaceOwner && pastDueTeams.length > 0) {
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
  }, [
    urgentReminderKey,
    notificationPrefs.enabled,
    notificationPrefs.urgentReminders,
    notificationSupport.permission
  ]);

  return {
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
    notificationPrefsRef,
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
  };
}
