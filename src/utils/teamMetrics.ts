import type {
  Player,
  PlayerStats,
  SeasonRecord,
  Team
} from "../types";
import { CLUB_PRACTICE_TEAM_ID } from "./storage";

export const isTeamInOffseason = (team: Team | null | undefined): boolean =>
  team?.seasonStatus === 'offseason';

export const isTeamInPracticeMode = (team: Team | null | undefined): boolean =>
  team?.seasonStatus === 'practice' || team?.id === CLUB_PRACTICE_TEAM_ID;

export const getPlayerName = (team: Team, playerId: string): string => {
  if (!playerId) return '';
  return team.players.find((p) => p.id === playerId)?.name || '';
};

export const formatTimeInput = (raw: string): string => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';

  const match = trimmed.match(/^(\d{1,4})(?:[:.](\d{1,2}))?\s*(a|am|p|pm)?\.?$/i);
  if (!match) return trimmed;

  const first = match[1];
  const explicitMin = match[2];
  const rawMeridiem = match[3]?.toLowerCase() || '';

  let hours = 0;
  let minutes = 0;

  if (explicitMin !== undefined) {
    if (first.length > 2) return trimmed;
    hours = parseInt(first, 10);
    minutes = parseInt(explicitMin, 10);
  } else if (first.length <= 2) {
    hours = parseInt(first, 10);
    minutes = 0;
  } else if (first.length === 3) {
    hours = parseInt(first.slice(0, 1), 10);
    minutes = parseInt(first.slice(1), 10);
  } else {
    hours = parseInt(first.slice(0, 2), 10);
    minutes = parseInt(first.slice(2), 10);
  }

  if (Number.isNaN(hours) || Number.isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return trimmed;
  }

  let meridiem: 'AM' | 'PM';
  if (hours === 0) {
    hours = 12;
    meridiem = 'AM';
  } else if (hours >= 13) {
    if (rawMeridiem.startsWith('a')) return trimmed;
    hours -= 12;
    meridiem = 'PM';
  } else if (rawMeridiem) {
    meridiem = rawMeridiem.startsWith('a') ? 'AM' : 'PM';
  } else {
    meridiem = hours >= 7 && hours <= 11 ? 'AM' : 'PM';
  }

  const mm = String(minutes).padStart(2, '0');
  return `${hours}:${mm} ${meridiem}`;
};

export const getAvailabilityCounts = (team: Team) => {
  let inCount = 0;
  let pendingCount = 0;
  let outCount = 0;
  team.players.forEach((p) => {
    if (p.status === 'in') inCount++;
    else if (p.status === 'out') outCount++;
    else pendingCount++;
  });
  return { inCount, pendingCount, outCount };
};

export const getTeamCoverageMetrics = (team: Team) => {
  const { inCount, pendingCount, outCount } = getAvailabilityCounts(team);
  const totalMatches = team.courts.length;
  const activeCourts = team.courts.filter((c) => !c.isDefaulted);
  const defaultedMatches = totalMatches - activeCourts.length;
  const filledMatches = team.courts.filter(
    (c) => Boolean(c.isDefaulted) || (c.slots.length > 0 && c.slots.every(Boolean))
  ).length;
  const totalSlots = activeCourts.reduce((sum, c) => sum + c.slots.length, 0);
  const filledSlots = activeCourts.reduce((sum, c) => sum + c.slots.filter(Boolean).length, 0);
  const openSlots = Math.max(0, totalSlots - filledSlots);

  const wave1Slots = activeCourts
    .filter((c) => c.timeSlot === '1st Hr')
    .reduce((sum, c) => sum + c.slots.length, 0);
  const wave2Slots = activeCourts
    .filter((c) => c.timeSlot === '2nd Hr')
    .reduce((sum, c) => sum + c.slots.length, 0);
  const wave3Slots = activeCourts
    .filter((c) => c.timeSlot === '3rd Hr')
    .reduce((sum, c) => sum + c.slots.length, 0);
  const standardMinPlayers = Math.max(wave1Slots, wave2Slots, wave3Slots);
  const hasDoubles = activeCourts.some((c) => c.type !== 'Singles');
  const hasSingles = activeCourts.some((c) => c.type === 'Singles');
  const splitHourMin = Math.ceil(totalSlots / 2);
  const canSplitHours = hasDoubles && hasSingles && splitHourMin > 0 && splitHourMin < standardMinPlayers;
  const playableMinPlayers = canSplitHours ? splitHourMin : standardMinPlayers;

  const isStandardCovered = standardMinPlayers === 0 ? totalMatches > 0 : inCount >= standardMinPlayers;
  const isSplitHourPlayable = !isStandardCovered && canSplitHours && inCount >= playableMinPlayers;
  const isPlayable = isStandardCovered || isSplitHourPlayable;
  const isShortPlayers = playableMinPlayers > 0 && inCount < playableMinPlayers && pendingCount === 0;
  const isRosterShortPotential = playableMinPlayers > 0 && inCount + pendingCount < playableMinPlayers;

  return {
    inCount,
    pendingCount,
    outCount,
    totalMatches,
    defaultedMatches,
    filledMatches,
    totalSlots,
    filledSlots,
    openSlots,
    idealPlayers: totalSlots,
    standardMinPlayers,
    playableMinPlayers,
    canSplitHours,
    isStandardCovered,
    isSplitHourPlayable,
    isPlayable,
    isShortPlayers,
    isRosterShortPotential
  };
};

export const computePlayerStats = (team: Team): Record<string, PlayerStats> => {
  const stats: Record<string, PlayerStats> = {};
  team.players.forEach((p) => {
    stats[p.id] = { totalPlayed: 0, singles: 0, doubles: 0, mixed: 0, timesOut: 0, gamesWon: 0 };
  });
  team.history.forEach((match) => {
    const playedIds = new Set<string>();
    (match.entries || []).forEach((entry) => {
      if (!stats[entry.playerId]) return;
      playedIds.add(entry.playerId);
      stats[entry.playerId].totalPlayed++;
      if (entry.format === 'Singles') stats[entry.playerId].singles++;
      else if (entry.format === 'Mixed') stats[entry.playerId].mixed++;
      else stats[entry.playerId].doubles++;
      const parsedGames = parseInt(entry.ourScore || '', 10);
      if (!Number.isNaN(parsedGames) && parsedGames >= 0) {
        stats[entry.playerId].gamesWon += parsedGames;
      }
    });
    team.players.forEach((p) => {
      if (!playedIds.has(p.id)) stats[p.id].timesOut++;
    });
  });
  return stats;
};

export const formatPlayerHistorySummary = (s: PlayerStats | undefined): string => {
  const doubles = s?.doubles || 0;
  const singles = s?.singles || 0;
  const mixed = s?.mixed || 0;
  const timesOut = s?.timesOut || 0;
  const parts = [`${doubles}D`, `${singles}S`];
  if (mixed > 0) parts.push(`${mixed}M`);
  parts.push(`${timesOut} Out`);
  return parts.join(' · ');
};

export interface PlayerMatchLogItem {
  matchId: string;
  date: string;
  opponent: string;
  homeAway: string;
  result: '' | 'W' | 'L' | 'T';
  formats: string[];
}

export const getPlayerMatchLog = (team: Team, playerId: string): PlayerMatchLogItem[] => {
  return (team.history || []).map((match) => {
    const formats = (match.entries || [])
      .filter((e) => e.playerId === playerId)
      .map((e) => e.format || 'Doubles');
    return {
      matchId: match.id,
      date: match.date || 'Match Day',
      opponent: match.opponent || 'Opponent',
      homeAway: match.homeAway || '',
      result: match.result || '',
      formats
    };
  });
};

export const computeSeasonRecord = (team: Team): SeasonRecord => {
  let wins = 0;
  let losses = 0;
  let ties = 0;
  team.history.forEach((m) => {
    if (m.result === 'W') wins++;
    else if (m.result === 'L') losses++;
    else if (m.result === 'T') ties++;
  });
  return { wins, losses, ties, total: team.history.length };
};

export const computeScorecardTotals = (team: Team) => {
  let ourGames = 0;
  let oppGames = 0;
  let hasAnyScore = false;
  team.courts.forEach((c) => {
    const o = parseInt(c.ourScore, 10);
    const a = parseInt(c.oppScore, 10);
    if (!Number.isNaN(o)) {
      ourGames += o;
      hasAnyScore = true;
    }
    if (!Number.isNaN(a)) {
      oppGames += a;
      hasAnyScore = true;
    }
  });
  return { ourGames, oppGames, hasAnyScore };
};

export const getUnassignedAvailablePlayers = (team: Team): Player[] => {
  const assigned = new Set<string>();
  team.courts.forEach((c) => {
    if (c.isDefaulted) return;
    c.slots.forEach((pid) => {
      if (pid) assigned.add(pid);
    });
  });
  return team.players.filter((p) => p.status === 'in' && !assigned.has(p.id));
};
