import type { MatchHistoryEntry, Team } from '../../types';
import {
  getShortCoachName,
  getTeamCoverageMetrics,
  isLoggedByOtherCoach,
  isTeamInOffseason,
  isTeamInPracticeMode
} from '../../utils/teamHelpers';
import { hasAssignedMatchplayPlayers } from '../../utils/practicePools';

export interface TeamDashboardStatus {
  team: Team;
  inCount: number;
  pendingCount: number;
  outCount: number;
  totalMatches: number;
  filledMatches: number;
  totalSlots: number;
  filledSlots: number;
  standardMinPlayers: number;
  playableMinPlayers: number;
  hasDetails: boolean;
  isShortPlayers: boolean;
  isCovered: boolean;
  isSplitHourPlayable: boolean;
  isLogged: boolean;
  isOffseason: boolean;
  isPractice: boolean;
  isReady: boolean;
  isPendingBadge: boolean;
  statusLabel: string;
}

export const TEAM_CARD_PALETTES = [
  { bg: 'linear-gradient(135deg, #0B192C 0%, #152D4F 100%)' },
  { bg: 'linear-gradient(135deg, #10223A 0%, #1B365A 100%)' },
  { bg: 'linear-gradient(135deg, #0D2034 0%, #183450 100%)' },
  { bg: 'linear-gradient(135deg, #13253E 0%, #203A5C 100%)' },
  { bg: 'linear-gradient(135deg, #0E1D31 0%, #193152 100%)' }
] as const;

export function getPlayerInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getTeamDashboardStatus(
  team: Team,
  sessionLoggedTeamIds: Set<string>,
  loggedMatchByTeamId?: Record<string, MatchHistoryEntry>,
  currentUserUid?: string | null
): TeamDashboardStatus {
  const m = getTeamCoverageMetrics(team);
  const isOffseason = isTeamInOffseason(team);
  const isPractice = isTeamInPracticeMode(team);
  const hasDetails = isPractice
    ? true
    : Boolean(
        team.matchInfo.date.trim() && team.matchInfo.opponent.trim() && team.matchInfo.location.trim()
      );
  const checkInDone = team.players.length > 0 && m.pendingCount === 0;
  const lineupDone = m.totalMatches > 0 && m.filledMatches === m.totalMatches;
  const loggedMatch = loggedMatchByTeamId?.[team.id] || null;
  const isLogged =
    !isOffseason && !isPractice && (sessionLoggedTeamIds.has(team.id) || Boolean(loggedMatch));
  const isReady = !isOffseason && m.isPlayable && checkInDone && lineupDone;

  let statusLabel = 'Needs Details';
  let isPendingBadge = false;

  if (isOffseason) {
    statusLabel = 'Off-Season';
  } else if (isPractice) {
    const practiceHasLineup = hasAssignedMatchplayPlayers(team);
    if (m.isShortPlayers) {
      const shortBy = Math.max(0, m.playableMinPlayers - m.inCount);
      statusLabel = `Short ${shortBy} Player${shortBy === 1 ? '' : 's'}`;
    } else if (isReady) {
      statusLabel = m.isSplitHourPlayable ? 'Split Hr Ready' : 'Ready';
    } else if (m.pendingCount > 0) {
      statusLabel = `${m.pendingCount} Pending`;
      isPendingBadge = true;
    } else if (!practiceHasLineup) {
      statusLabel = 'Groups Not Set';
    } else if (m.openSlots > 0) {
      const openMatches = Math.max(1, m.totalMatches - m.filledMatches);
      statusLabel = `${openMatches} Open Court${openMatches === 1 ? '' : 's'}`;
    } else {
      statusLabel = 'Open';
    }
  } else if (isLogged) {
    if (isLoggedByOtherCoach(loggedMatch, currentUserUid)) {
      const byName = loggedMatch?.loggedByName ? getShortCoachName(loggedMatch.loggedByName) : 'Coach';
      statusLabel = `Logged · ${byName}`;
    } else {
      statusLabel = 'Match Logged';
    }
  } else if (m.isShortPlayers) {
    const shortBy = Math.max(0, m.playableMinPlayers - m.inCount);
    statusLabel = `Short ${shortBy} Player${shortBy === 1 ? '' : 's'}`;
  } else if (isReady && hasDetails) {
    statusLabel = m.isSplitHourPlayable ? 'Split Hour Ready' : 'Lineup Ready';
  } else if (m.pendingCount > 0) {
    statusLabel = `${m.pendingCount} Pending`;
    isPendingBadge = true;
  } else if (m.openSlots > 0) {
    const openMatches = Math.max(1, m.totalMatches - m.filledMatches);
    statusLabel = `${openMatches} Open Court${openMatches === 1 ? '' : 's'}`;
  }

  return {
    team,
    inCount: m.inCount,
    pendingCount: m.pendingCount,
    outCount: m.outCount,
    totalMatches: m.totalMatches,
    filledMatches: m.filledMatches,
    totalSlots: m.totalSlots,
    filledSlots: m.filledSlots,
    standardMinPlayers: m.standardMinPlayers,
    playableMinPlayers: m.playableMinPlayers,
    hasDetails,
    isShortPlayers: !isOffseason && m.isShortPlayers,
    isCovered: m.isStandardCovered,
    isSplitHourPlayable: m.isSplitHourPlayable,
    isLogged,
    isOffseason,
    isPractice,
    isReady,
    isPendingBadge,
    statusLabel
  };
}
