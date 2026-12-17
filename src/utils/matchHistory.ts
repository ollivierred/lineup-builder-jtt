import type {
  ArchivedPlayerSummary,
  ArchivedSeason,
  MatchHistoryEntry,
  Team
} from "../types";
import { uid } from "./storage";
import { computeScorecardTotals, isTeamInPracticeMode } from "./teamMetrics";

export interface MatchLoggerInfo {
  uid?: string;
  name?: string;
}

const RECENT_LOG_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export const normalizeMatchText = (value?: string): string =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const getShortCoachName = (name?: string): string => {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'Coach';
  if (/^coach\s+/i.test(clean)) {
    const parts = clean.split(' ');
    return parts.slice(0, 2).join(' ');
  }
  return clean.split(' ')[0] || clean;
};

export const isRecentlyLoggedMatch = (
  entry: MatchHistoryEntry | null | undefined,
  nowMs = Date.now(),
  windowDays = 7
): boolean => {
  if (!entry || typeof entry.loggedAtMs !== 'number' || !Number.isFinite(entry.loggedAtMs)) {
    return false;
  }
  const ageMs = nowMs - entry.loggedAtMs;
  return ageMs >= -60_000 && ageMs <= windowDays * 24 * 60 * 60 * 1000;
};

export const isLoggedByOtherCoach = (
  entry: MatchHistoryEntry | null | undefined,
  currentUserUid?: string | null
): boolean => {
  if (!entry) return false;
  const loggerUid = (entry.loggedByUid || '').trim();
  const viewerUid = (currentUserUid || '').trim();
  if (loggerUid && viewerUid) {
    return loggerUid !== viewerUid;
  }
  return false;
};

export const formatShortLoggedAge = (loggedAtMs?: number, nowMs = Date.now()): string => {
  if (typeof loggedAtMs !== 'number' || !Number.isFinite(loggedAtMs) || loggedAtMs <= 0) {
    return '';
  }
  const diffMs = Math.max(0, nowMs - loggedAtMs);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days}d ago`;
  return '';
};

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
] as const;

export const formatLoggedDateTime = (loggedAtMs?: number, nowMs = Date.now()): string => {
  if (typeof loggedAtMs !== 'number' || !Number.isFinite(loggedAtMs) || loggedAtMs <= 0) {
    return '';
  }
  const d = new Date(loggedAtMs);
  if (Number.isNaN(d.getTime())) return '';
  const month = SHORT_MONTH_NAMES[d.getMonth()];
  const day = d.getDate();
  const year = d.getFullYear();
  const refYear = new Date(nowMs).getFullYear();
  const hours24 = d.getHours();
  const hours12 = hours24 % 12 || 12;
  const mins = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const datePart = year === refYear ? `${month} ${day}` : `${month} ${day}, ${year}`;
  return `${datePart}, ${hours12}:${mins} ${ampm}`;
};

export const formatLoggedAttribution = (
  entry: MatchHistoryEntry | null | undefined,
  currentUserUid?: string | null,
  nowMs = Date.now()
): string => {
  if (!entry) return 'Logged';
  const loggedWhen = formatLoggedDateTime(entry.loggedAtMs, nowMs);
  const otherCoach = isLoggedByOtherCoach(entry, currentUserUid);
  const hasLoggerUid = Boolean((entry.loggedByUid || '').trim());
  const isSelf = hasLoggerUid && Boolean(currentUserUid) && !otherCoach;
  const coachName = entry.loggedByName ? getShortCoachName(entry.loggedByName) : '';

  if (otherCoach && coachName) {
    return loggedWhen ? `Logged by ${coachName} · ${loggedWhen}` : `Logged by ${coachName}`;
  }
  if (otherCoach) {
    return loggedWhen ? `Logged by another coach · ${loggedWhen}` : 'Logged by another coach';
  }
  if (isSelf) {
    return loggedWhen ? `Logged by you · ${loggedWhen}` : 'Logged by you';
  }
  if (coachName) {
    return loggedWhen ? `Logged by ${coachName} · ${loggedWhen}` : `Logged by ${coachName}`;
  }
  return loggedWhen ? `Logged ${loggedWhen}` : 'Logged';
};

export const findLoggedMatchForCurrentWeek = (
  team: Team,
  nowMs = Date.now()
): MatchHistoryEntry | null => {
  const history = team.history || [];
  if (history.length === 0) return null;

  const activeDate = normalizeMatchText(team.matchInfo?.date);
  const activeOpp = normalizeMatchText(team.matchInfo?.opponent);

  if (!activeDate && !activeOpp) return null;

  for (const entry of history) {
    const entryDate = normalizeMatchText(entry.date);
    const entryOpp = normalizeMatchText(entry.opponent);

    if (activeDate && activeOpp) {
      if (entryDate === activeDate && entryOpp === activeOpp) {
        return entry;
      }
    } else if (activeDate && !activeOpp) {
      if (
        entryDate === activeDate &&
        (entryOpp === '' || entryOpp === 'opponent') &&
        isRecentlyLoggedMatch(entry, nowMs)
      ) {
        return entry;
      }
    } else if (!activeDate && activeOpp) {
      if (entryOpp === activeOpp && isRecentlyLoggedMatch(entry, nowMs)) {
        return entry;
      }
    }
  }

  return null;
};

export const findRecentMatchLoggedByOtherCoach = (
  team: Team,
  currentUserUid?: string | null,
  nowMs = Date.now()
): MatchHistoryEntry | null => {
  if (!currentUserUid) return null;
  for (const entry of team.history || []) {
    if (
      isLoggedByOtherCoach(entry, currentUserUid) &&
      typeof entry.loggedAtMs === 'number' &&
      nowMs - entry.loggedAtMs <= RECENT_LOG_WINDOW_MS &&
      nowMs - entry.loggedAtMs >= -60_000
    ) {
      return entry;
    }
  }
  return null;
};

export const buildMatchHistoryEntry = (
  team: Team,
  logger?: MatchLoggerInfo,
  loggedAtMs = Date.now()
): MatchHistoryEntry => {
  const entries: MatchHistoryEntry['entries'] = [];
  team.courts.forEach((c) => {
    if (c.isDefaulted) return;
    const courtLabel = String(c.label || '').trim();
    const ourScore = String(c.ourScore || '').trim();
    const oppScore = String(c.oppScore || '').trim();
    c.slots.forEach((pid) => {
      if (pid) {
        entries.push({
          playerId: pid,
          format: c.type || 'Doubles',
          ...(courtLabel ? { court: courtLabel } : {}),
          ...(ourScore ? { ourScore } : {}),
          ...(oppScore ? { oppScore } : {})
        });
      }
    });
  });
  const availablePlayerIds = Array.from(
    new Set([
      ...team.players.filter((p) => p.status === 'in').map((p) => p.id),
      ...entries.map((e) => e.playerId)
    ])
  );
  const { ourGames, oppGames, hasAnyScore } = computeScorecardTotals(team);
  let result: '' | 'W' | 'L' | 'T' = '';
  if (hasAnyScore) {
    result = ourGames > oppGames ? 'W' : ourGames < oppGames ? 'L' : 'T';
  }
  const loggedByUid = (logger?.uid || '').trim();
  const loggedByName = (logger?.name || '').trim();
  return {
    id: uid('match'),
    date: team.matchInfo.date || 'Match Day',
    opponent: team.matchInfo.opponent || 'Opponent',
    homeAway: team.matchInfo.homeAway || 'Home',
    result,
    scoreSummary: hasAnyScore ? `${ourGames}-${oppGames}` : '',
    entries,
    ...(availablePlayerIds.length > 0 ? { availablePlayerIds } : {}),
    ...(loggedByUid ? { loggedByUid } : {}),
    ...(loggedByName ? { loggedByName } : {}),
    ...(Number.isFinite(loggedAtMs) && loggedAtMs > 0 ? { loggedAtMs: Math.round(loggedAtMs) } : {})
  };
};

export const teamHasLoggableActivity = (team: Team): boolean => {
  if (isTeamInPracticeMode(team)) return false;
  const scores = computeScorecardTotals(team);
  if (scores.hasAnyScore) return true;
  if (team.courts.some((c) => c.slots.some(Boolean))) return true;
  return Boolean(team.matchInfo.opponent.trim());
};

export const getDefaultSeasonLabel = (now: Date = new Date()): string => {
  const month = now.getMonth(); // 0 = Jan .. 11 = Dec
  const year = now.getFullYear();
  if (month >= 2 && month <= 4) return `Spring ${year}`;
  if (month >= 5 && month <= 7) return `Summer ${year}`;
  if (month >= 8 && month <= 10) return `Fall ${year}`;
  return `Winter ${year}`;
};

export const formatArchivedSeasonDate = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

export const buildArchivedSeason = (
  team: Team,
  label: string,
  extraEntry?: MatchHistoryEntry | null,
  archivedAt: string = new Date().toISOString()
): ArchivedSeason => {
  const cleanLabel = String(label || '').trim() || getDefaultSeasonLabel(new Date(archivedAt));
  const matches: MatchHistoryEntry[] = [
    ...(extraEntry ? [extraEntry] : []),
    ...(team.history || [])
  ];

  let wins = 0;
  let losses = 0;
  let ties = 0;
  matches.forEach((m) => {
    if (m.result === 'W') wins++;
    else if (m.result === 'L') losses++;
    else if (m.result === 'T') ties++;
  });

  const rosterIds = new Set(team.players.map((p) => p.id));
  const summaryMap = new Map<string, ArchivedPlayerSummary>();

  team.players.forEach((p) => {
    summaryMap.set(p.id, {
      playerId: p.id,
      name: p.name || 'Player',
      totalPlayed: 0,
      singles: 0,
      doubles: 0,
      mixed: 0,
      timesOut: 0,
      gamesWon: 0
    });
  });

  matches.forEach((match) => {
    const playedIds = new Set<string>();
    (match.entries || []).forEach((entry) => {
      if (!entry.playerId) return;
      let summary = summaryMap.get(entry.playerId);
      if (!summary) {
        summary = {
          playerId: entry.playerId,
          name: 'Former Player',
          totalPlayed: 0,
          singles: 0,
          doubles: 0,
          mixed: 0,
          timesOut: 0,
          gamesWon: 0
        };
        summaryMap.set(entry.playerId, summary);
      }
      playedIds.add(entry.playerId);
      summary.totalPlayed++;
      if (entry.format === 'Singles') summary.singles++;
      else if (entry.format === 'Mixed') summary.mixed++;
      else summary.doubles++;
      const parsedGames = parseInt(entry.ourScore || '', 10);
      if (!Number.isNaN(parsedGames) && parsedGames >= 0) {
        summary.gamesWon += parsedGames;
      }
    });
    rosterIds.forEach((pid) => {
      if (!playedIds.has(pid)) {
        const summary = summaryMap.get(pid);
        if (summary) summary.timesOut++;
      }
    });
  });

  const playerSummaries = Array.from(summaryMap.values()).sort((a, b) => {
    if (b.totalPlayed !== a.totalPlayed) return b.totalPlayed - a.totalPlayed;
    return a.name.localeCompare(b.name);
  });

  return {
    id: uid('season'),
    teamId: team.id,
    teamName: team.name || 'My JTT Team',
    label: cleanLabel.slice(0, 60),
    archivedAt,
    record: { wins, losses, ties, total: matches.length },
    matches,
    playerSummaries
  };
};

export const recomputeArchivedSeason = (
  season: ArchivedSeason,
  extraPlayers: Array<{ id: string; name: string }> = []
): ArchivedSeason => {
  const matches = season.matches || [];
  let wins = 0;
  let losses = 0;
  let ties = 0;
  matches.forEach((m) => {
    if (m.result === 'W') wins++;
    else if (m.result === 'L') losses++;
    else if (m.result === 'T') ties++;
  });

  const knownRoster = new Map<string, string>();
  (season.playerSummaries || []).forEach((p) => {
    if (p?.playerId) {
      knownRoster.set(p.playerId, (p.name || '').trim() || 'Player');
    }
  });
  extraPlayers.forEach((p) => {
    if (p?.id && p.name.trim()) {
      knownRoster.set(p.id, p.name.trim());
    }
  });

  const summaryMap = new Map<string, ArchivedPlayerSummary>();
  knownRoster.forEach((name, playerId) => {
    summaryMap.set(playerId, {
      playerId,
      name,
      totalPlayed: 0,
      singles: 0,
      doubles: 0,
      mixed: 0,
      timesOut: 0,
      gamesWon: 0
    });
  });

  matches.forEach((match) => {
    const playedIds = new Set<string>();
    (match.entries || []).forEach((entry) => {
      if (!entry.playerId) return;
      let summary = summaryMap.get(entry.playerId);
      if (!summary) {
        summary = {
          playerId: entry.playerId,
          name: knownRoster.get(entry.playerId) || 'Player',
          totalPlayed: 0,
          singles: 0,
          doubles: 0,
          mixed: 0,
          timesOut: 0,
          gamesWon: 0
        };
        summaryMap.set(entry.playerId, summary);
      }
      playedIds.add(entry.playerId);
      summary.totalPlayed++;
      if (entry.format === 'Singles') summary.singles++;
      else if (entry.format === 'Mixed') summary.mixed++;
      else summary.doubles++;
      const parsedGames = parseInt(entry.ourScore || '', 10);
      if (!Number.isNaN(parsedGames) && parsedGames >= 0) {
        summary.gamesWon += parsedGames;
      }
    });
    summaryMap.forEach((summary, pid) => {
      if (!playedIds.has(pid)) {
        summary.timesOut++;
      }
    });
  });

  const playerSummaries = Array.from(summaryMap.values()).sort((a, b) => {
    if (b.totalPlayed !== a.totalPlayed) return b.totalPlayed - a.totalPlayed;
    if (b.gamesWon !== a.gamesWon) return b.gamesWon - a.gamesWon;
    return a.name.localeCompare(b.name);
  });

  return {
    ...season,
    teamName: (season.teamName || '').trim().slice(0, 60) || 'My JTT Team',
    label: (season.label || '').trim().slice(0, 60) || getDefaultSeasonLabel(),
    record: { wins, losses, ties, total: matches.length },
    matches,
    playerSummaries
  };
};

export const createEmptyArchivedSeason = (
  teamName: string,
  label: string,
  archivedAt: string = new Date().toISOString()
): ArchivedSeason => {
  const cleanTeam = String(teamName || '').trim().slice(0, 60) || 'My JTT Team';
  const cleanLabel = String(label || '').trim().slice(0, 60) || getDefaultSeasonLabel(new Date(archivedAt));
  return {
    id: uid('season'),
    teamId: uid('team'),
    teamName: cleanTeam,
    label: cleanLabel,
    archivedAt,
    record: { wins: 0, losses: 0, ties: 0, total: 0 },
    matches: [],
    playerSummaries: []
  };
};

export const archivedSeasonToVirtualTeam = (season: ArchivedSeason): Team => ({
  id: season.teamId || season.id,
  name: season.teamName || 'JTT Team',
  matchInfo: {
    date: '',
    opponent: '',
    location: '',
    homeAway: 'Home',
    checkInTime: '',
    doublesTime: '',
    singlesTime: '',
    locked: false
  },
  players: (season.playerSummaries || []).map((p) => ({
    id: p.playerId,
    name: p.name,
    gender: 'M',
    status: 'pending',
    available: false
  })),
  courts: [],
  history: season.matches || []
});

export const getMergedArchivedSeasons = (
  workspaceArchives?: ArchivedSeason[],
  teamOrTeams?: Team | Team[] | null
): ArchivedSeason[] => {
  const byId = new Map<string, ArchivedSeason>();
  (workspaceArchives || []).forEach((s) => {
    if (s && s.id) byId.set(s.id, s);
  });
  const teamList = Array.isArray(teamOrTeams)
    ? teamOrTeams
    : teamOrTeams
      ? [teamOrTeams]
      : [];
  teamList.forEach((team) => {
    (team?.archivedSeasons || []).forEach((s) => {
      if (s && s.id && !byId.has(s.id)) {
        byId.set(s.id, {
          ...s,
          ...(s.teamId || team.id ? { teamId: s.teamId || team.id } : {}),
          ...(s.teamName || team.name ? { teamName: s.teamName || team.name } : {})
        });
      }
    });
  });
  return Array.from(byId.values()).sort((a, b) => {
    const ta = Date.parse(a.archivedAt || '');
    const tb = Date.parse(b.archivedAt || '');
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });
};

export interface ArchivedSeasonGroup {
  key: string;
  label: string;
  archivedAt: string;
  totalMatches: number;
  wins: number;
  losses: number;
  ties: number;
  teams: ArchivedSeason[];
}

export const groupArchivedSeasonsByLabel = (
  seasons: ArchivedSeason[]
): ArchivedSeasonGroup[] => {
  const byKey = new Map<string, ArchivedSeasonGroup>();

  (seasons || []).forEach((s) => {
    if (!s || !s.id) return;
    const rawLabel = (s.label || '').trim() || 'Past Season';
    const key = rawLabel.toLowerCase().replace(/\s+/g, ' ');
    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        label: rawLabel,
        archivedAt: s.archivedAt || '',
        totalMatches: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        teams: []
      };
      byKey.set(key, group);
    }
    group.teams.push(s);
    group.totalMatches += s.record?.total ?? (s.matches?.length || 0);
    group.wins += s.record?.wins || 0;
    group.losses += s.record?.losses || 0;
    group.ties += s.record?.ties || 0;
    const curTs = Date.parse(group.archivedAt || '');
    const nextTs = Date.parse(s.archivedAt || '');
    if (Number.isFinite(nextTs) && (!Number.isFinite(curTs) || nextTs > curTs)) {
      group.archivedAt = s.archivedAt;
    }
  });

  const groups = Array.from(byKey.values());
  groups.forEach((g) => {
    g.teams.sort((a, b) => (a.teamName || '').localeCompare(b.teamName || ''));
  });
  groups.sort((a, b) => {
    const ta = Date.parse(a.archivedAt || '');
    const tb = Date.parse(b.archivedAt || '');
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });
  return groups;
};

export const buildSeasonWrapUpText = (teamName: string, season: ArchivedSeason): string => {
  const displayTeamName = season.teamName || teamName || 'JTT Team';
  const { wins, losses, ties, total } = season.record;
  const recordStr =
    wins + losses + ties > 0
      ? `${wins}-${losses}${ties > 0 ? `-${ties}` : ''}`
      : total > 0
        ? `${total} ${total === 1 ? 'match' : 'matches'} played`
        : 'Season complete';

  const lines: string[] = [
    `${displayTeamName} — ${season.label} Season Wrap-Up`,
    `Final Record: ${recordStr}${total > 0 && wins + losses + ties > 0 ? ` (${total} ${total === 1 ? 'match' : 'matches'})` : ''}`
  ];

  if (season.matches.length > 0) {
    lines.push('');
    lines.push('Match Results:');
    [...season.matches].reverse().forEach((m) => {
      const resultPart = m.result ? `${m.result}${m.scoreSummary ? ` ${m.scoreSummary}` : ''}` : m.scoreSummary || 'Logged';
      lines.push(`• ${m.date || 'Match Day'} vs ${m.opponent || 'Opponent'} (${m.homeAway || 'Home'}) — ${resultPart}`);
    });
  }

  const activePlayers = season.playerSummaries.filter((p) => p.totalPlayed > 0 || season.matches.length > 0);
  if (activePlayers.length > 0) {
    lines.push('');
    lines.push('Player Participation:');
    activePlayers.forEach((p) => {
      const parts = [`${p.doubles}D`, `${p.singles}S`];
      if (p.mixed > 0) parts.push(`${p.mixed}M`);
      const gamesPart = p.gamesWon > 0 ? ` · ${p.gamesWon} games won` : '';
      lines.push(`• ${p.name}: ${p.totalPlayed} played (${parts.join(' / ')})${gamesPart}`);
    });
  }

  lines.push('');
  lines.push('Thank you all for a great season!');
  return lines.join('\n');
};

