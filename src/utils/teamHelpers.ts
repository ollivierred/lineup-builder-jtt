import { DEFAULT_MATCHPLAY_PRESET } from '../constants';
import type {
  ArchivedPlayerSummary,
  ArchivedSeason,
  ClubRosterMember,
  Court,
  CourtType,
  MatchHistoryEntry,
  MatchplayPreset,
  Player,
  PlayerStats,
  SeasonRecord,
  Team,
  TimeSlot
} from '../types';
import { CLUB_PRACTICE_TEAM_ID, MAX_CLUB_ROSTER, createCourt, createDefaultCourts, formatStandardPhone, sanitizeFirestoreId, uid } from './storage';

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

interface FlowEdge {
  to: number;
  rev: number;
  cap: number;
  cost: number;
}

const getFormatHistoryCount = (s: PlayerStats | undefined, format: CourtType): number => {
  if (!s) return 0;
  if (format === 'Singles') return s.singles;
  if (format === 'Mixed') return s.mixed;
  return s.doubles;
};

const getFormatStepCost = (priorFormat: number, priorTotal: number): number =>
  Math.round((priorFormat / (priorTotal + 1)) * 10000) + priorFormat * 50;

export const MAX_TEAM_COURTS = 30;

export const getCourtSlotsPerSide = (type: CourtType): number => (type === 'Singles' ? 1 : 2);

export const isHeadToHeadCourt = (court: Court, team?: Team | null): boolean =>
  isTeamInPracticeMode(team) || court.slots.length >= getCourtSlotsPerSide(court.type) * 2;

export const ensureCourtSlotShape = (court: Court, headToHead: boolean): Court => {
  const sideSize = getCourtSlotsPerSide(court.type);
  const expected = headToHead ? sideSize * 2 : sideSize;
  if (court.slots.length === expected) return court;
  return {
    ...court,
    slots: Array.from({ length: expected }, (_, idx) => court.slots[idx] || '')
  };
};

export const splitCourtSides = (
  court: Court,
  team?: Team | null
): { isHeadToHead: boolean; sideSize: number; sideA: string[]; sideB: string[] } => {
  const sideSize = getCourtSlotsPerSide(court.type);
  const headToHead = isHeadToHeadCourt(court, team);
  if (!headToHead) {
    return {
      isHeadToHead: false,
      sideSize,
      sideA: court.slots,
      sideB: []
    };
  }
  const padded = Array.from({ length: sideSize * 2 }, (_, idx) => court.slots[idx] || '');
  return {
    isHeadToHead: true,
    sideSize,
    sideA: padded.slice(0, sideSize),
    sideB: padded.slice(sideSize, sideSize * 2)
  };
};

export const formatCourtMatchup = (
  team: Team,
  court: Court,
  openLabel = 'Open'
): {
  isHeadToHead: boolean;
  sideANames: string[];
  sideBNames: string[];
  sideAText: string;
  sideBText: string;
  fullText: string;
} => {
  const { isHeadToHead, sideA, sideB } = splitCourtSides(court, team);
  const sideANames = sideA.map((pid) => getPlayerName(team, pid) || openLabel);
  const sideBNames = sideB.map((pid) => getPlayerName(team, pid) || openLabel);
  const sideAText = sideANames.join(' / ');
  const sideBText = sideBNames.join(' / ');
  return {
    isHeadToHead,
    sideANames,
    sideBNames,
    sideAText,
    sideBText,
    fullText: isHeadToHead ? `${sideAText} vs ${sideBText}` : sideAText
  };
};

export interface CourtSetupConfig {
  firstHrDoubles: number;
  firstHrSingles: number;
  secondHrDoubles: number;
  secondHrSingles: number;
}

export const getCourtSetupCounts = (courts: Court[]): CourtSetupConfig => {
  let firstHrDoubles = 0;
  let firstHrSingles = 0;
  let secondHrDoubles = 0;
  let secondHrSingles = 0;
  courts.forEach((c) => {
    const isSingles = c.type === 'Singles';
    if (c.timeSlot === '2nd Hr') {
      if (isSingles) secondHrSingles++;
      else secondHrDoubles++;
    } else {
      if (isSingles) firstHrSingles++;
      else firstHrDoubles++;
    }
  });
  return { firstHrDoubles, firstHrSingles, secondHrDoubles, secondHrSingles };
};

export const buildSuggestedPracticeSetup = (
  inCount: number,
  mode: 'doubles' | 'mixed',
  headToHead = true
): CourtSetupConfig => {
  const safeIn = Math.max(2, Math.floor(inCount));
  const doublesPlayers = headToHead ? 4 : 2;
  const singlesPlayers = headToHead ? 2 : 1;

  if (mode === 'doubles') {
    const maxPerHr = Math.floor(MAX_TEAM_COURTS / 2);
    let perHrDoubles = Math.min(maxPerHr, Math.floor(safeIn / doublesPlayers));
    const rem = safeIn - perHrDoubles * doublesPlayers;
    let perHrSingles =
      headToHead && rem >= singlesPlayers && perHrDoubles + 1 <= maxPerHr ? 1 : 0;
    if (perHrDoubles === 0 && perHrSingles === 0) {
      if (headToHead) perHrSingles = 1;
      else perHrDoubles = 1;
    }
    return {
      firstHrDoubles: perHrDoubles,
      firstHrSingles: perHrSingles,
      secondHrDoubles: perHrDoubles,
      secondHrSingles: perHrSingles
    };
  }

  const maxFirstHr = Math.floor(MAX_TEAM_COURTS / 2);
  let firstHrDoubles = Math.min(maxFirstHr, Math.floor(safeIn / doublesPlayers));
  const rem = safeIn - firstHrDoubles * doublesPlayers;
  let firstHrSingles =
    headToHead && rem >= singlesPlayers && firstHrDoubles + 1 < MAX_TEAM_COURTS ? 1 : 0;
  if (firstHrDoubles === 0 && firstHrSingles === 0) {
    if (headToHead) firstHrSingles = 1;
    else firstHrDoubles = 1;
  }
  const remainingBudget = Math.max(0, MAX_TEAM_COURTS - firstHrDoubles - firstHrSingles);
  const secondHrSingles = Math.min(
    remainingBudget,
    Math.max(1, Math.floor(safeIn / singlesPlayers))
  );
  return {
    firstHrDoubles,
    firstHrSingles,
    secondHrDoubles: 0,
    secondHrSingles
  };
};

export const buildConfiguredCourts = (
  existingCourts: Court[],
  rawConfig: CourtSetupConfig,
  headToHead = false
): Court[] => {
  const clampCount = (v: number) => Math.max(0, Math.min(MAX_TEAM_COURTS, Math.floor(v || 0)));
  let remaining = MAX_TEAM_COURTS;
  const take = (want: number) => {
    const actual = Math.min(clampCount(want), remaining);
    remaining -= actual;
    return actual;
  };

  let firstHrDoubles = take(rawConfig.firstHrDoubles);
  const firstHrSingles = take(rawConfig.firstHrSingles);
  const secondHrDoubles = take(rawConfig.secondHrDoubles);
  const secondHrSingles = take(rawConfig.secondHrSingles);

  if (firstHrDoubles + firstHrSingles + secondHrDoubles + secondHrSingles === 0) {
    firstHrDoubles = 1;
  }

  const pickBucket = (
    wave: TimeSlot,
    isSingles: boolean,
    targetCount: number
  ): Court[] => {
    const matching = existingCourts.filter(
      (c) => (c.timeSlot === '2nd Hr' ? '2nd Hr' : '1st Hr') === wave && (c.type === 'Singles') === isSingles
    );
    const kept = matching
      .slice(0, targetCount)
      .map((c) => ensureCourtSlotShape({ ...c, timeSlot: wave }, headToHead));
    const toAdd = Math.max(0, targetCount - kept.length);
    for (let i = 0; i < toAdd; i++) {
      const fresh = createCourt(isSingles ? 'Singles' : 'Doubles', kept.length + 1, headToHead);
      kept.push({ ...fresh, timeSlot: wave });
    }
    return kept;
  };

  const assembled: Court[] = [
    ...pickBucket('1st Hr', false, firstHrDoubles),
    ...pickBucket('1st Hr', true, firstHrSingles),
    ...pickBucket('2nd Hr', false, secondHrDoubles),
    ...pickBucket('2nd Hr', true, secondHrSingles)
  ];

  const typeCounters: Record<CourtType, number> = {
    Doubles: 0,
    Singles: 0,
    Mixed: 0
  };

  return assembled.map((c) => {
    const nextNum = (typeCounters[c.type] || 0) + 1;
    typeCounters[c.type] = nextNum;
    return {
      ...c,
      label: `${c.type} #${nextNum}`
    };
  });
};

export interface AutoFillResult {
  courts: Court[];
  distinctPlayersScheduled: number;
  filledSlots: number;
  totalSlots: number;
  inCount: number;
  rebuiltFullLineup: boolean;
  autoSplitHours: boolean;
}

export interface AutoFillOptions {
  shufflePairings?: boolean;
  rng?: () => number;
}

/**
 * Optimal JTT Lineup Auto-Fill:
 * 1. If 3 players are IN and courts are stacked (e.g. 2D in 1st Hr + 2S in 2nd Hr), auto-splits into 1D+1S per hour.
 * 2. Maximizes distinct IN players scheduled (e.g., if 6 are IN for 6 spots, all 6 play once).
 * 3. When choosing subs (IN > spots) or double-duty (IN < spots), prioritizes players with fewest total matches played.
 * 4. Globally assigns players to Singles vs Doubles (and Mixed) to balance each player's historical format counts.
 * 5. Never double-books a player in the same time wave (1st Hr / 2nd Hr), and ensures different Singles & Doubles
 *    assignments between 1st Hr and 2nd Hr when players play both hours (e.g. 3-player Split Hr).
 * 6. When options.shufflePairings is true (Practice Mode), rotates fresh doubles partners and matchups
 *    while preserving availability windows, no same-wave double-booking, and distinct-player coverage.
 */
export const buildAutoFilledCourts = (
  team: Team,
  options?: AutoFillOptions
): AutoFillResult => {
  const shufflePairings = Boolean(options?.shufflePairings);
  const rng = options?.rng || Math.random;
  const stats = computePlayerStats(team);
  const baseInPlayers = team.players.filter((p) => p.status === 'in');
  const inPlayers = [...baseInPlayers];
  if (shufflePairings && inPlayers.length > 1) {
    for (let i = inPlayers.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = inPlayers[i];
      inPlayers[i] = inPlayers[j];
      inPlayers[j] = tmp;
    }
  }
  const inPlayerSet = new Set(inPlayers.map((p) => p.id));
  const totalSlots = team.courts
    .filter((c) => !c.isDefaulted)
    .reduce((sum, c) => sum + c.slots.length, 0);

  if (inPlayers.length === 0 || totalSlots === 0) {
    return {
      courts: team.courts.map((c) => ({
        ...c,
        slots: c.isDefaulted ? c.slots.map(() => '') : [...c.slots]
      })),
      distinctPlayersScheduled: 0,
      filledSlots: team.courts
        .filter((c) => !c.isDefaulted)
        .reduce((sum, c) => sum + c.slots.filter(Boolean).length, 0),
      totalSlots,
      inCount: inPlayers.length,
      rebuiltFullLineup: false,
      autoSplitHours: false
    };
  }

  // First pass: validate existing slots so only valid, non-conflicting IN players are kept.
  const nextCourts = team.courts.map((c) => ({
    ...c,
    slots: c.isDefaulted ? c.slots.map(() => '') : [...c.slots]
  }));
  const waveUsed: Record<TimeSlot, Set<string>> = {
    '1st Hr': new Set<string>(),
    '2nd Hr': new Set<string>(),
    '3rd Hr': new Set<string>()
  };
  let validFilledCount = 0;

  nextCourts.forEach((court) => {
    if (court.isDefaulted) return;
    const used = waveUsed[court.timeSlot];
    court.slots = court.slots.map((pid) => {
      if (pid && inPlayerSet.has(pid) && !used.has(pid)) {
        used.add(pid);
        validFilledCount++;
        return pid;
      }
      return '';
    });
  });

  const collectCourtPartnerPairs = (court: Court): string[] => {
    const pairs: string[] = [];
    if (court.type === 'Singles') return pairs;
    if (court.slots.length >= 2 && court.slots[0] && court.slots[1]) {
      pairs.push([court.slots[0], court.slots[1]].sort().join('|'));
    }
    if (court.slots.length >= 4 && court.slots[2] && court.slots[3]) {
      pairs.push([court.slots[2], court.slots[3]].sort().join('|'));
    }
    return pairs;
  };

  const collectCourtOpponentPairs = (court: Court): string[] => {
    const matchups: string[] = [];
    if (court.type === 'Singles' && court.slots.length >= 2 && court.slots[0] && court.slots[1]) {
      matchups.push([court.slots[0], court.slots[1]].sort().join('|'));
    } else if (court.type !== 'Singles' && court.slots.length >= 4) {
      const sideA = [court.slots[0], court.slots[1]].filter(Boolean);
      const sideB = [court.slots[2], court.slots[3]].filter(Boolean);
      sideA.forEach((a) => {
        sideB.forEach((b) => {
          matchups.push([a, b].sort().join('|'));
        });
      });
    }
    return matchups;
  };

  const previousDoublesPairs = new Set<string>();
  const previousOpponentPairs = new Set<string>();
  const previousPlayerCourtIds = new Map<string, Set<string>>();
  const previousPlayerFormats = new Map<string, Set<CourtType>>();
  if (shufflePairings) {
    team.courts.forEach((court) => {
      if (court.isDefaulted) return;
      collectCourtPartnerPairs(court).forEach((key) => previousDoublesPairs.add(key));
      collectCourtOpponentPairs(court).forEach((key) => previousOpponentPairs.add(key));
      court.slots.forEach((pid) => {
        if (!pid) return;
        const cSet = previousPlayerCourtIds.get(pid) || new Set<string>();
        cSet.add(court.id);
        previousPlayerCourtIds.set(pid, cSet);
        const fSet = previousPlayerFormats.get(pid) || new Set<CourtType>();
        fSet.add(court.type);
        previousPlayerFormats.set(pid, fSet);
      });
    });
  }

  // If every slot is already filled with valid IN players (or Practice Mix Pairings is active),
  // rebuild from scratch so Auto-Fill re-optimizes or rotates cleanly.
  const rebuiltFullLineup = validFilledCount === totalSlots || (shufflePairings && validFilledCount > 0);
  if (rebuiltFullLineup) {
    waveUsed['1st Hr'].clear();
    waveUsed['2nd Hr'].clear();
    waveUsed['3rd Hr'].clear();
    nextCourts.forEach((court) => {
      court.slots = court.slots.map(() => '');
    });
  }

  // Auto-split into 1D + 1S per hour when only 3 players are IN in JTT mode and one hour requires 4+ players.
  let autoSplitHours = false;
  if (!isTeamInPracticeMode(team) && inPlayers.length === 3 && (validFilledCount === 0 || rebuiltFullLineup)) {
    const w1Slots = nextCourts
      .filter((c) => !c.isDefaulted && c.timeSlot === '1st Hr')
      .reduce((sum, c) => sum + c.slots.length, 0);
    const w2Slots = nextCourts
      .filter((c) => !c.isDefaulted && c.timeSlot === '2nd Hr')
      .reduce((sum, c) => sum + c.slots.length, 0);

    if (w1Slots > 3 && w2Slots < 3) {
      const doublesInW1 = nextCourts.filter((c) => !c.isDefaulted && c.timeSlot === '1st Hr' && c.type !== 'Singles');
      const singlesInW2 = nextCourts.filter((c) => !c.isDefaulted && c.timeSlot === '2nd Hr' && c.type === 'Singles');
      if (doublesInW1.length >= 2 && singlesInW2.length >= 1) {
        doublesInW1[doublesInW1.length - 1].timeSlot = '2nd Hr';
        singlesInW2[0].timeSlot = '1st Hr';
        autoSplitHours = true;
      }
    } else if (w2Slots > 3 && w1Slots < 3) {
      const doublesInW2 = nextCourts.filter((c) => !c.isDefaulted && c.timeSlot === '2nd Hr' && c.type !== 'Singles');
      const singlesInW1 = nextCourts.filter((c) => !c.isDefaulted && c.timeSlot === '1st Hr' && c.type === 'Singles');
      if (doublesInW2.length >= 2 && singlesInW1.length >= 1) {
        doublesInW2[doublesInW2.length - 1].timeSlot = '1st Hr';
        singlesInW1[0].timeSlot = '2nd Hr';
        autoSplitHours = true;
      }
    }
  }

  // Collect open slots and pre-assigned counts for partially filled lineups.
  interface OpenSlot {
    courtIdx: number;
    slotIdx: number;
    wave: TimeSlot;
    format: CourtType;
  }

  const openSlots: OpenSlot[] = [];
  const preAssignedTotal: Record<string, number> = {};
  const preAssignedByFormat: Record<string, Record<CourtType, number>> = {};

  inPlayers.forEach((p) => {
    preAssignedTotal[p.id] = 0;
    preAssignedByFormat[p.id] = { Singles: 0, Doubles: 0, Mixed: 0 };
  });

  nextCourts.forEach((court, courtIdx) => {
    if (court.isDefaulted) return;
    court.slots.forEach((pid, slotIdx) => {
      if (pid) {
        preAssignedTotal[pid] = (preAssignedTotal[pid] || 0) + 1;
        preAssignedByFormat[pid][court.type] = (preAssignedByFormat[pid][court.type] || 0) + 1;
      } else {
        openSlots.push({
          courtIdx,
          slotIdx,
          wave: court.timeSlot,
          format: court.type
        });
      }
    });
  });

  // Build Minimum-Cost Maximum-Flow graph:
  // SRC -> Player (cap 1 per match tier) -> PlayerWave (cap 1 per wave) -> OpenSlot (cap 1) -> SNK
  const N = inPlayers.length;
  const K = openSlots.length;
  const SRC = 0;
  const playerNode = (i: number) => 1 + i;
  const playerWaveNode = (i: number, waveIdx: number) => 1 + N + i * 3 + waveIdx;
  const slotNode = (k: number) => 1 + 4 * N + k;
  const SNK = 1 + 4 * N + K;
  const nodeCount = SNK + 1;

  const graph: FlowEdge[][] = Array.from({ length: nodeCount }, () => []);
  const addEdge = (from: number, to: number, cap: number, cost: number): FlowEdge => {
    const fwd: FlowEdge = { to, rev: graph[to].length, cap, cost };
    const bwd: FlowEdge = { to: from, rev: graph[from].length, cap: 0, cost: -cost };
    graph[from].push(fwd);
    graph[to].push(bwd);
    return fwd;
  };

  const maxTimesOut = Math.max(0, ...inPlayers.map((p) => stats[p.id]?.timesOut || 0));
  const DOUBLE_DUTY_PENALTY = 10_000_000;
  const REPEAT_SINGLES_TODAY_PENALTY = 500_000;
  const REPEAT_DOUBLES_PAIR_PENALTY = 400_000;
  const PREVIOUS_DOUBLES_PAIR_PENALTY = 200_000;
  const PREVIOUS_COURT_PENALTY = 25_000;
  const TOTAL_PLAYED_WEIGHT = 50_000;
  const TIMES_OUT_WEIGHT = 500;

  // Precompute deterministic random tiebreakers when Practice Mix Pairings is enabled.
  const shuffleEdgeJitter = new Map<string, number>();
  if (shufflePairings) {
    openSlots.forEach((slot) => {
      inPlayers.forEach((player) => {
        shuffleEdgeJitter.set(
          `${player.id}|${slot.courtIdx}:${slot.slotIdx}`,
          Math.floor(rng() * 15_000)
        );
      });
    });
  }

  // Connect SRC -> Player with tiered match capacities (ensuring all distinct players play before any double-duty).
  inPlayers.forEach((player, i) => {
    const pStats = stats[player.id];
    const alreadyCount = preAssignedTotal[player.id] || 0;
    const baseParticipationCost = shufflePairings
      ? Math.floor(rng() * 2000) + i
      : (pStats?.totalPlayed || 0) * TOTAL_PLAYED_WEIGHT +
        (maxTimesOut - (pStats?.timesOut || 0)) * TIMES_OUT_WEIGHT +
        i;

    const availableWaves =
      (waveUsed['1st Hr'].has(player.id) ? 0 : 1) +
      (waveUsed['2nd Hr'].has(player.id) ? 0 : 1) +
      (waveUsed['3rd Hr'].has(player.id) ? 0 : 1);

    for (let matchNum = 0; matchNum < availableWaves; matchNum++) {
      const nthMatchToday = alreadyCount + matchNum;
      const tierPenalty = nthMatchToday * DOUBLE_DUTY_PENALTY;
      addEdge(SRC, playerNode(i), 1, tierPenalty + baseParticipationCost);
    }

    if (!waveUsed['1st Hr'].has(player.id)) {
      addEdge(playerNode(i), playerWaveNode(i, 0), 1, 0);
    }
    if (!waveUsed['2nd Hr'].has(player.id)) {
      addEdge(playerNode(i), playerWaveNode(i, 1), 1, 0);
    }
    if (!waveUsed['3rd Hr'].has(player.id)) {
      addEdge(playerNode(i), playerWaveNode(i, 2), 1, 0);
    }
  });

  // Connect PlayerWave -> OpenSlot weighted by format balance cost (or fresh-rotation cost in Practice Mode).
  const assignmentEdges: { playerIdx: number; slotIdxInOpen: number; edge: FlowEdge }[] = [];

  openSlots.forEach((slot, k) => {
    const waveIdx = slot.wave === '3rd Hr' ? 2 : slot.wave === '2nd Hr' ? 1 : 0;
    const courtId = nextCourts[slot.courtIdx].id;
    inPlayers.forEach((player, i) => {
      if (waveUsed[slot.wave].has(player.id)) return;
      if (player.availabilityWindow === '1st Hr' && slot.wave !== '1st Hr') return;
      if (player.availabilityWindow === '2nd Hr' && slot.wave !== '2nd Hr') return;
      let formatCost: number;
      if (shufflePairings) {
        const samePrevCourt = previousPlayerCourtIds.get(player.id)?.has(courtId)
          ? PREVIOUS_COURT_PENALTY
          : 0;
        const samePrevFormat = previousPlayerFormats.get(player.id)?.has(slot.format) ? 10_000 : 0;
        const jitter = shuffleEdgeJitter.get(`${player.id}|${slot.courtIdx}:${slot.slotIdx}`) || 0;
        formatCost = samePrevCourt + samePrevFormat + jitter;
      } else {
        const pStats = stats[player.id];
        const preFormatToday = preAssignedByFormat[player.id]?.[slot.format] || 0;
        const priorFormat = getFormatHistoryCount(pStats, slot.format) + preFormatToday;
        const priorTotal = (pStats?.totalPlayed || 0) + (preAssignedTotal[player.id] || 0);
        const repeatSinglesPenalty =
          slot.format === 'Singles' && preFormatToday > 0 ? REPEAT_SINGLES_TODAY_PENALTY : 0;
        formatCost = getFormatStepCost(priorFormat, priorTotal) + repeatSinglesPenalty;
      }
      const edge = addEdge(playerWaveNode(i, waveIdx), slotNode(k), 1, formatCost);
      assignmentEdges.push({ playerIdx: i, slotIdxInOpen: k, edge });
    });
    addEdge(slotNode(k), SNK, 1, 0);
  });

  // Run Successive Shortest Path (SPFA / Bellman-Ford) to compute exact Min-Cost Max-Flow.
  while (true) {
    const dist = new Array<number>(nodeCount).fill(Infinity);
    const parentNode = new Array<number>(nodeCount).fill(-1);
    const parentEdge = new Array<number>(nodeCount).fill(-1);
    const inQueue = new Array<boolean>(nodeCount).fill(false);

    dist[SRC] = 0;
    const queue: number[] = [SRC];
    inQueue[SRC] = true;

    for (let head = 0; head < queue.length; head++) {
      const u = queue[head];
      inQueue[u] = false;
      const edges = graph[u];
      for (let ei = 0; ei < edges.length; ei++) {
        const e = edges[ei];
        if (e.cap > 0 && dist[u] + e.cost < dist[e.to]) {
          dist[e.to] = dist[u] + e.cost;
          parentNode[e.to] = u;
          parentEdge[e.to] = ei;
          if (!inQueue[e.to]) {
            queue.push(e.to);
            inQueue[e.to] = true;
          }
        }
      }
    }

    if (dist[SNK] === Infinity) break;

    let push = Infinity;
    for (let v = SNK; v !== SRC; v = parentNode[v]) {
      const u = parentNode[v];
      const e = graph[u][parentEdge[v]];
      if (e.cap < push) push = e.cap;
    }

    for (let v = SNK; v !== SRC; v = parentNode[v]) {
      const u = parentNode[v];
      const ei = parentEdge[v];
      const e = graph[u][ei];
      e.cap -= push;
      graph[v][e.rev].cap += push;
    }
  }

  // Apply optimal assignments to open slots.
  const openSlotSet = new Set<string>(openSlots.map((s) => `${s.courtIdx}:${s.slotIdx}`));
  assignmentEdges.forEach(({ playerIdx, slotIdxInOpen, edge }) => {
    if (edge.cap === 0) {
      const slot = openSlots[slotIdxInOpen];
      nextCourts[slot.courtIdx].slots[slot.slotIdx] = inPlayers[playerIdx].id;
    }
  });

  // 2-opt intra-wave polish pass: evaluates the whole lineup after any same-wave swap so that:
  // 1. No player plays Singles in both 1st Hr and 2nd Hr when another player is available.
  // 2. No identical Doubles pair plays together in both 1st Hr and 2nd Hr when partners can be varied.
  // 3. Overall Singles/Doubles historical balance is strictly minimized.
  const computeTotalLineupPolishCost = (): number => {
    let cost = 0;
    const perPlayerFormats: Record<string, CourtType[]> = {};
    const doublesPairCounts = new Map<string, number>();
    const opponentPairCounts = new Map<string, number>();
    const REPEAT_OPPONENT_PENALTY = 120_000;
    const PREVIOUS_OPPONENT_PENALTY = 80_000;

    nextCourts.forEach((court, courtIdx) => {
      collectCourtPartnerPairs(court).forEach((pairKey) => {
        const seen = doublesPairCounts.get(pairKey) || 0;
        if (seen > 0) cost += REPEAT_DOUBLES_PAIR_PENALTY;
        if (shufflePairings && previousDoublesPairs.has(pairKey)) {
          cost += PREVIOUS_DOUBLES_PAIR_PENALTY;
        }
        doublesPairCounts.set(pairKey, seen + 1);
      });

      if (shufflePairings) {
        collectCourtOpponentPairs(court).forEach((oppKey) => {
          const seen = opponentPairCounts.get(oppKey) || 0;
          if (seen > 0) cost += REPEAT_OPPONENT_PENALTY;
          if (previousOpponentPairs.has(oppKey)) {
            cost += PREVIOUS_OPPONENT_PENALTY;
          }
          opponentPairCounts.set(oppKey, seen + 1);
        });
      }

      court.slots.forEach((pid, slotIdx) => {
        if (!pid) return;
        if (!perPlayerFormats[pid]) perPlayerFormats[pid] = [];
        perPlayerFormats[pid].push(court.type);
        if (shufflePairings) {
          if (previousPlayerCourtIds.get(pid)?.has(court.id)) {
            cost += PREVIOUS_COURT_PENALTY;
          }
          cost += shuffleEdgeJitter.get(`${pid}|${courtIdx}:${slotIdx}`) || 0;
        }
      });
    });

    Object.entries(perPlayerFormats).forEach(([pid, formatsToday]) => {
      const pStats = stats[pid];
      const counts: Record<CourtType, number> = {
        Singles: pStats?.singles || 0,
        Doubles: pStats?.doubles || 0,
        Mixed: pStats?.mixed || 0
      };
      let total = pStats?.totalPlayed || 0;
      let singlesToday = 0;

      formatsToday.forEach((fmt) => {
        if (fmt === 'Singles') {
          singlesToday++;
          if (singlesToday > 1) cost += REPEAT_SINGLES_TODAY_PENALTY;
        }
        if (!shufflePairings) {
          cost += getFormatStepCost(counts[fmt], total);
        }
        counts[fmt]++;
        total++;
      });
    });

    return cost;
  };

  let improved = true;
  let guard = 0;
  while (improved && guard < 30) {
    improved = false;
    guard++;
    let bestCost = computeTotalLineupPolishCost();
    let bestPair: [OpenSlot, OpenSlot] | null = null;

    for (let a = 0; a < openSlots.length; a++) {
      for (let b = a + 1; b < openSlots.length; b++) {
        const sA = openSlots[a];
        const sB = openSlots[b];
        if (sA.wave !== sB.wave) continue;
        if (sA.courtIdx === sB.courtIdx) {
          const sameCourt = nextCourts[sA.courtIdx];
          const isCrossSideDoubles =
            sameCourt.type !== 'Singles' &&
            sameCourt.slots.length >= 4 &&
            (sA.slotIdx < 2) !== (sB.slotIdx < 2);
          if (!isCrossSideDoubles) continue;
        }
        if (!openSlotSet.has(`${sA.courtIdx}:${sA.slotIdx}`) || !openSlotSet.has(`${sB.courtIdx}:${sB.slotIdx}`)) {
          continue;
        }
        const pA = nextCourts[sA.courtIdx].slots[sA.slotIdx];
        const pB = nextCourts[sB.courtIdx].slots[sB.slotIdx];
        if (!pA || !pB || pA === pB) continue;

        nextCourts[sA.courtIdx].slots[sA.slotIdx] = pB;
        nextCourts[sB.courtIdx].slots[sB.slotIdx] = pA;
        const candidateCost = computeTotalLineupPolishCost();
        nextCourts[sA.courtIdx].slots[sA.slotIdx] = pA;
        nextCourts[sB.courtIdx].slots[sB.slotIdx] = pB;

        if (candidateCost < bestCost) {
          bestCost = candidateCost;
          bestPair = [sA, sB];
        }
      }
    }

    if (bestPair) {
      const [sA, sB] = bestPair;
      const tmp = nextCourts[sA.courtIdx].slots[sA.slotIdx];
      nextCourts[sA.courtIdx].slots[sA.slotIdx] = nextCourts[sB.courtIdx].slots[sB.slotIdx];
      nextCourts[sB.courtIdx].slots[sB.slotIdx] = tmp;
      improved = true;
    }
  }

  const distinctSet = new Set<string>();
  let filledSlots = 0;
  nextCourts.forEach((c) => {
    c.slots.forEach((pid) => {
      if (pid) {
        filledSlots++;
        distinctSet.add(pid);
      }
    });
  });

  return {
    courts: nextCourts,
    distinctPlayersScheduled: distinctSet.size,
    filledSlots,
    totalSlots,
    inCount: inPlayers.length,
    rebuiltFullLineup,
    autoSplitHours
  };
};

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

export const formatTeamLineupBlock = (team: Team): string => {
  const m = team.matchInfo;
  const metrics = getTeamCoverageMetrics(team);

  let firstHrCourts = team.courts.filter((c) => c.timeSlot === '1st Hr');
  let secondHrCourts = team.courts.filter((c) => c.timeSlot === '2nd Hr');

  // If 3 players (split-hour playable) are checked IN while courts are still stacked as 2D + 2S,
  // pair 1 Doubles + 1 Singles per hour so the time headings reflect Doubles/Singles.
  if (metrics.isSplitHourPlayable) {
    const w1HasDoublesOnly =
      firstHrCourts.length >= 2 && firstHrCourts.every((c) => c.type !== 'Singles');
    const w2HasSinglesOnly =
      secondHrCourts.length >= 1 && secondHrCourts.every((c) => c.type === 'Singles');
    const w2HasDoublesOnly =
      secondHrCourts.length >= 2 && secondHrCourts.every((c) => c.type !== 'Singles');
    const w1HasSinglesOnly =
      firstHrCourts.length >= 1 && firstHrCourts.every((c) => c.type === 'Singles');

    if (w1HasDoublesOnly && w2HasSinglesOnly) {
      const movedDoubles = firstHrCourts[firstHrCourts.length - 1];
      const movedSingles = secondHrCourts[0];
      firstHrCourts = [...firstHrCourts.slice(0, -1), movedSingles];
      secondHrCourts = [movedDoubles, ...secondHrCourts.slice(1)];
    } else if (w2HasDoublesOnly && w1HasSinglesOnly) {
      const movedDoubles = secondHrCourts[secondHrCourts.length - 1];
      const movedSingles = firstHrCourts[0];
      secondHrCourts = [...secondHrCourts.slice(0, -1), movedSingles];
      firstHrCourts = [movedDoubles, ...firstHrCourts.slice(1)];
    }
  }

  const formatCounters: Record<string, number> = {};

  const formatWaveSection = (timeVal: string, courts: Team['courts']) => {
    if (courts.length === 0) return '';
    const timeStr = (timeVal || '').trim() || 'TBD';
    const hasDoubles = courts.some((c) => c.type !== 'Singles');
    const hasSingles = courts.some((c) => c.type === 'Singles');
    const isMixedWave = hasDoubles && hasSingles;
    const headerLabel = isMixedWave ? 'Doubles/Singles' : hasDoubles ? 'Doubles' : 'Singles';

    const orderedWaveCourts = isMixedWave
      ? [...courts].sort((a, b) => (a.type === 'Singles' ? 1 : 0) - (b.type === 'Singles' ? 1 : 0))
      : courts;

    const rows = orderedWaveCourts
      .map((c, idx) => {
        const playersText = c.isDefaulted
          ? 'Default'
          : formatCourtMatchup(team, c, 'Open').fullText;
        if (!isMixedWave) {
          return `#${idx + 1}. ${playersText}`;
        }
        const typeCode = c.type === 'Singles' ? 'S' : c.type === 'Mixed' ? 'M' : 'D';
        formatCounters[typeCode] = (formatCounters[typeCode] || 0) + 1;
        return `#${formatCounters[typeCode]}${typeCode}. ${playersText}`;
      })
      .join('\n');
    return `${timeStr} - ${headerLabel}\n${rows}`;
  };

  return [
    formatWaveSection(m.doublesTime, firstHrCourts),
    formatWaveSection(m.singlesTime, secondHrCourts)
  ]
    .filter(Boolean)
    .join('\n\n');
};

export const hasRsvpLinkTag = (tpl: string): boolean =>
  /\[RSVP(?:\s+Link)?\]|\{RsvpLink\}/i.test(String(tpl || ''));

const parseSimpleClockMins = (raw?: string | null): number | null => {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const m = clean.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let hours = parseInt(m[1], 10);
  const mins = m[2] ? parseInt(m[2], 10) : 0;
  if (Number.isNaN(hours) || Number.isNaN(mins) || mins < 0 || mins > 59) return null;
  const suffix = (m[3] || '').toLowerCase();
  if (suffix === 'pm') {
    if (hours < 1 || hours > 12) return null;
    if (hours !== 12) hours += 12;
  } else if (suffix === 'am') {
    if (hours < 1 || hours > 12) return null;
    if (hours === 12) hours = 0;
  } else {
    if (hours < 0 || hours > 23) return null;
    if (hours >= 1 && hours <= 7) hours += 12;
  }
  return hours * 60 + mins;
};

const formatSimpleClockMins = (totalMins: number): string => {
  const normalized = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const hours12 = hours24 % 12 || 12;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  return `${hours12}:${String(mins).padStart(2, '0')} ${suffix}`;
};

const extractSimpleStartClock = (raw?: string | null): string => {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const direct = parseSimpleClockMins(clean);
  if (direct != null) return formatSimpleClockMins(direct);
  const rangeMatch = clean.match(/^(\d{1,2}(?::\d{2})?)\s*(am|pm)?\s*[-–—]\s*\d{1,2}(?::\d{2})?\s*(am|pm)?$/i);
  if (rangeMatch) {
    const startCandidate = `${rangeMatch[1]}${rangeMatch[2] || rangeMatch[3] ? ` ${rangeMatch[2] || rangeMatch[3]}` : ''}`;
    const mins = parseSimpleClockMins(startCandidate);
    if (mins != null) return formatSimpleClockMins(mins);
  }
  return '';
};

const formatSimpleTimeRange = (start?: string | null, end?: string | null): string => {
  const sClean = String(start || '').trim();
  const eClean = String(end || '').trim();
  if (!sClean && !eClean) return '';
  if (!eClean) return sClean;
  if (!sClean) return eClean;
  const sMins = parseSimpleClockMins(sClean);
  const eMins = parseSimpleClockMins(eClean);
  if (sMins != null && eMins != null) {
    const sFmt = formatSimpleClockMins(sMins);
    const eFmt = formatSimpleClockMins(eMins);
    if (sFmt.slice(-2) === eFmt.slice(-2)) {
      return `${sFmt.slice(0, -3)} - ${eFmt}`;
    }
    return `${sFmt} - ${eFmt}`;
  }
  return `${sClean} - ${eClean}`;
};

const parseSimpleWarmupEndMins = (raw?: string | null): number | null => {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const rangeMatch = clean.match(
    /^\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*[-–—]\s*(\d{1,2}(?::\d{2})?)\s*(am|pm)?$/i
  );
  if (!rangeMatch) return null;
  const endCandidate = `${rangeMatch[1]}${rangeMatch[2] ? ` ${rangeMatch[2]}` : ''}`;
  return parseSimpleClockMins(endCandidate);
};

const parseSimpleWarmupDurMins = (raw?: string | null): number | null => {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const durMatch = clean.match(/^(\d{1,3})\s*(?:m|min|mins|minute|minutes)$/i);
  if (!durMatch) return null;
  const mins = parseInt(durMatch[1], 10);
  return !Number.isNaN(mins) && mins >= 0 && mins <= 120 ? mins : null;
};

const resolveMatchplayTemplateTimes = (
  team: Team
): {
  start: string;
  end: string;
  roundCount: 1 | 2 | 3;
  roundDurationMinutes: number;
  timeWindow: string;
  warmup: string;
  r1: string;
  r2: string;
  r3: string;
} => {
  const m = team.matchInfo;
  const ciUpper = (m.checkInTime || '').trim().toUpperCase();
  const dtUpper = (m.doublesTime || '').trim().toUpperCase();
  const stUpper = (m.singlesTime || '').trim().toUpperCase();
  const isLegacyDefault =
    (ciUpper === '3:45 PM' && dtUpper === '4:00 PM' && stUpper === '5:00 PM') || ciUpper === '2:45 PM';
  const roundCount: 1 | 2 | 3 = m.roundCount === 1 ? 1 : m.roundCount === 2 ? 2 : 3;

  const warmup = isLegacyDefault ? '3:00 PM' : (m.checkInTime || '').trim();
  const r1 = isLegacyDefault ? '3:30 PM' : (m.doublesTime || '').trim() || '3:30 PM';
  const r2 = isLegacyDefault ? '4:00 PM' : (m.singlesTime || '').trim() || '4:00 PM';

  const explicitR3 = isLegacyDefault
    ? ''
    : team.courts
        .find((c) => c.timeSlot === '3rd Hr' && typeof c.roundTime === 'string' && c.roundTime.trim())
        ?.roundTime?.trim() || '';

  const r1Mins = parseSimpleClockMins(r1);
  const r2Mins = parseSimpleClockMins(r2);
  let gap = 30;
  if (r1Mins != null && r2Mins != null) {
    const diff = r2Mins - r1Mins;
    if (diff >= 15 && diff <= 90) gap = diff;
  }

  let finalR1 = r1;
  let finalR2 = r2;
  let finalR3 = explicitR3 || (r2Mins != null ? formatSimpleClockMins(r2Mins + gap) : '4:30 PM');

  const explicitStart = (m.startTime || '').trim();
  const explicitEnd = (m.endTime || '').trim();
  const explicitStartMins = parseSimpleClockMins(explicitStart);
  const explicitEndMins = parseSimpleClockMins(explicitEnd);
  const warmupRangeEndMins = parseSimpleWarmupEndMins(warmup);
  const warmupDurationMins = parseSimpleWarmupDurMins(warmup);

  const legacyLastRoundTime = roundCount === 1 ? finalR1 : roundCount === 2 ? finalR2 : finalR3;
  const legacyLastRoundMins = parseSimpleClockMins(legacyLastRoundTime);
  const fallbackStart = extractSimpleStartClock(warmup) || extractSimpleStartClock(finalR1) || '3:00 PM';
  const fallbackEnd = legacyLastRoundMins != null ? formatSimpleClockMins(legacyLastRoundMins + gap) : '5:00 PM';

  const effectiveStartMins = explicitStartMins ?? parseSimpleClockMins(fallbackStart);
  const effectiveEndMins = explicitEndMins ?? parseSimpleClockMins(fallbackEnd);

  let roundDurationMinutes = gap;

  const shouldAutoDeriveRounds =
    (explicitStartMins != null || explicitEndMins != null) &&
    effectiveStartMins != null &&
    effectiveEndMins != null &&
    effectiveEndMins > effectiveStartMins;

  if (shouldAutoDeriveRounds) {
    const totalMins = effectiveEndMins - effectiveStartMins;
    let playStartMins = effectiveStartMins;
    if (
      warmupRangeEndMins != null &&
      warmupRangeEndMins > effectiveStartMins &&
      warmupRangeEndMins < effectiveEndMins
    ) {
      playStartMins = warmupRangeEndMins;
    } else if (
      warmupDurationMins != null &&
      effectiveStartMins + warmupDurationMins < effectiveEndMins
    ) {
      playStartMins = effectiveStartMins + warmupDurationMins;
    } else if (warmup) {
      const defaultOffset = totalMins >= 90 ? 30 : totalMins >= 45 ? 15 : 0;
      playStartMins = effectiveStartMins + defaultOffset;
    }
    const playSpan = Math.max(15, effectiveEndMins - playStartMins);
    const exactPerRound = playSpan / roundCount;
    const roundStep =
      playSpan % roundCount === 0
        ? Math.max(10, exactPerRound)
        : Math.max(10, Math.floor(exactPerRound / 5) * 5);
    roundDurationMinutes = roundStep;
    finalR1 = formatSimpleClockMins(playStartMins);
    finalR2 = formatSimpleClockMins(playStartMins + roundStep);
    finalR3 = formatSimpleClockMins(playStartMins + roundStep * 2);
  }

  const start = explicitStart || fallbackStart;
  const end = explicitEnd || fallbackEnd;
  const timeWindow = formatSimpleTimeRange(start, end);

  return {
    start,
    end,
    roundCount,
    roundDurationMinutes,
    timeWindow,
    warmup,
    r1: finalR1,
    r2: finalR2,
    r3: finalR3
  };
};

export const applyTemplateTags = (tpl: string, team: Team, rsvpUrl?: string): string => {
  const m = team.matchInfo;
  const isPractice = isTeamInPracticeMode(team);
  const pendingPlayers = team.players.filter((p) => p.status === 'pending');
  const pending = pendingPlayers.map((p) => p.name).join('\n') || 'None';
  const subPlayers = getUnassignedAvailablePlayers(team);
  const subs = subPlayers.map((p) => p.name).join('\n') || 'None';
  const cleanRsvpUrl = (rsvpUrl || '').trim();
  const cleanLocation = (m.location || '').trim();
  const mpTimes = resolveMatchplayTemplateTimes(team);
  const activeRoundParts = [
    `R1 ${mpTimes.r1}`,
    ...(mpTimes.roundCount >= 2 ? [`R2 ${mpTimes.r2}`] : []),
    ...(mpTimes.roundCount >= 3 ? [`R3 ${mpTimes.r3}`] : [])
  ];
  const roundsSummary = activeRoundParts.join(' · ');
  const scheduleSummary = [
    ...(mpTimes.warmup ? [`${mpTimes.warmup} Warmup`] : []),
    ...activeRoundParts
  ].join(', ');

  let text = String(tpl || '').replace(/\r\n/g, '\n');

  // If there are no subs, cleanly omit the default "Matchplay / Subs" block so there's no empty section
  if (subPlayers.length === 0) {
    text = text.replace(/\n{0,2}Matchplay \/ Subs:?\s*\n(?:\[Subs\]|\{Subs\})(?=\n|$)/i, '');
  }

  // Omit blank Location, Time, or Warmup label lines cleanly when empty in Matchplay templates
  if (isPractice && !cleanLocation) {
    text = text.replace(/(?:^|\n)[ \t]*Location:[ \t]*(?:\[Location\]|\{Location\})[ \t]*(?=\n|$)/gi, '');
  }
  if (!mpTimes.timeWindow) {
    text = text.replace(/(?:^|\n)[ \t]*Time:[ \t]*(?:\[Time\]|\{Time\})[ \t]*(?=\n|$)/gi, '');
  }
  if (!mpTimes.warmup) {
    text = text.replace(/(?:^|\n)[ \t]*Warmup:[ \t]*(?:\[Warmup\]|\{Warmup\})[ \t]*(?=\n|$)/gi, '');
  }

  // If no RSVP link is active, cleanly omit standalone link cue lines and adapt link-dependent phrasing
  if (!cleanRsvpUrl) {
    text = text
      .replace(
        /(?:^|\n{1,2})(?:(?:Tap\s+to\s+confirm(?:\s*\([^)\n]*\))?|(?:Quick\s+)?(?:Confirm|RSVP(?:\s+Link)?))\s*:?[ \t]*(?:\n[ \t]*)?)?(?:\[RSVP(?:\s+Link)?\]|\{RsvpLink\})[ \t]*(?=\n|$)/gi,
        ''
      )
      .replace(/[ \t]+using the link below\b/gi, '')
      .replace(/\bplease use the link below\b/gi, (match) =>
        match[0] === 'P' ? 'Please reply IN or OUT' : 'please reply IN or OUT'
      );
  }

  const sessionFallback = 'Club Matchplay';
  const opponentFallback = isPractice ? 'Practice Match Play' : 'Opponent';

  return text
    .replace(/\[Team\]|\{Team\}/g, team.name || 'My JTT Team')
    .replace(/\[Date\]|\{Date\}/g, m.date || 'TBD')
    .replace(/\[Session\]|\{Session\}/gi, m.opponent.trim() || sessionFallback)
    .replace(/\[Opponent\]|\{Opponent\}/g, m.opponent.trim() || opponentFallback)
    .replace(/\[Location\]|\{Location\}/g, cleanLocation || (isPractice ? '' : 'TBD'))
    .replace(/\[Home\/Away\]|\{HomeAway\}/g, m.homeAway || 'Home')
    .replace(/\[Check-In\]|\{CheckInTime\}/g, m.checkInTime || 'TBD')
    .replace(/\[Time\]|\{Time\}/gi, mpTimes.timeWindow)
    .replace(/\[Start\]|\{Start\}/gi, mpTimes.start)
    .replace(/\[End\]|\{End\}/gi, mpTimes.end)
    .replace(/\[Warmup\]|\{Warmup\}/gi, mpTimes.warmup)
    .replace(/\[Rounds\]|\{Rounds\}/gi, roundsSummary)
    .replace(/\[Schedule\]|\{Schedule\}/gi, scheduleSummary)
    .replace(/\[R1\]|\{R1\}/gi, mpTimes.r1)
    .replace(/\[R2\]|\{R2\}/gi, mpTimes.r2)
    .replace(/\[R3\]|\{R3\}/gi, mpTimes.r3)
    .replace(/\[Doubles\]|\{DoublesTime\}/g, m.doublesTime || 'TBD')
    .replace(/\[Singles\]|\{SinglesTime\}/g, m.singlesTime || 'TBD')
    .replace(/\{PendingList\}/g, pending)
    .replace(/\[Lineup\]|\{LineupBlock\}/g, formatTeamLineupBlock(team))
    .replace(/\[Subs\]|\{Subs\}/g, subs)
    .replace(/\[RSVP(?:\s+Link)?\]|\{RsvpLink\}/gi, cleanRsvpUrl)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

export const attachRsvpLinkToMessage = (message: string, tpl: string, rsvpUrl?: string): string => {
  const cleanUrl = (rsvpUrl || '').trim();
  if (!cleanUrl) return message;
  if (hasRsvpLinkTag(tpl) || message.includes(cleanUrl)) return message;
  return `${message}\n\nTap to confirm (no login):\n${cleanUrl}`;
};

export const buildCoachTextMessage = (team: Team): string => {
  const datePart = (team.matchInfo.date || '').trim() || 'Match Day';
  const header = isTeamInPracticeMode(team)
    ? `Practice Lineup for ${datePart}`
    : `JTT Lineup for ${datePart}`;
  const lineupBlock = formatTeamLineupBlock(team);
  return lineupBlock ? `${header}\n\n${lineupBlock}` : header;
};

export const MAX_PLAYER_PHONES = 4;

export const formatPhoneInput = (raw: string): string => formatStandardPhone(raw);

export const phoneDedupeKey = (raw: string): string => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) {
    return digits.slice(1);
  }
  return digits;
};

export const normalizePlayerPhones = (
  rawPhones?: unknown,
  fallbackSingle?: unknown
): string[] => {
  const candidates: string[] = [];
  if (Array.isArray(rawPhones)) {
    for (const item of rawPhones) {
      if (typeof item === 'string' && item.trim()) candidates.push(item);
    }
  }
  if (typeof fallbackSingle === 'string' && fallbackSingle.trim()) {
    candidates.unshift(fallbackSingle);
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    const formatted = formatPhoneInput(raw);
    if (!formatted) continue;
    const key = phoneDedupeKey(formatted) || formatted.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(formatted);
    if (out.length >= MAX_PLAYER_PHONES) break;
  }
  return out;
};

export const getPlayerPhones = (
  player: Pick<Player, 'parentPhone' | 'parentPhones'>
): string[] => normalizePlayerPhones(player.parentPhones, player.parentPhone);

export const sanitizeSmsNumber = (phone: string): string => {
  const trimmed = String(phone || '').trim();
  if (!trimmed) return '';
  const withoutPlusOne = trimmed.replace(/^\+1[\s.-]*/, '').trim();
  const digits = withoutPlusOne.replace(/\D/g, '');
  if (digits.length < 3) return '';
  if (digits.length === 11 && digits.startsWith('1')) {
    return digits.slice(1);
  }
  return digits.slice(0, 15);
};

const joinNaturalList = (items: string[]): string => {
  const clean = items.map((s) => s.trim()).filter(Boolean);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} & ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')} & ${clean[clean.length - 1]}`;
};

export interface SiblingNameParts {
  displayName: string;
  firstNamesText: string;
  lastNameText: string;
}

export const formatSiblingNames = (rawNames: string[]): SiblingNameParts => {
  const names = rawNames.map((n) => String(n || '').trim()).filter(Boolean);
  if (names.length === 0) {
    return { displayName: '', firstNamesText: '', lastNameText: '' };
  }
  if (names.length === 1) {
    const parts = names[0].split(/\s+/).filter(Boolean);
    const first = parts[0] || names[0];
    const last = parts.length > 1 ? parts[parts.length - 1] : '';
    return {
      displayName: names[0],
      firstNamesText: first,
      lastNameText: last || first
    };
  }

  const parsed = names.map((full) => {
    const parts = full.split(/\s+/).filter(Boolean);
    const first = parts[0] || full;
    const last = parts.length > 1 ? parts[parts.length - 1] : '';
    return { full, first, last };
  });

  const firstNamesText = joinNaturalList(parsed.map((p) => p.first));
  const nonEmptyLasts = parsed.map((p) => p.last).filter(Boolean);
  const allHaveLast = nonEmptyLasts.length === parsed.length;
  const sharedLast =
    allHaveLast &&
    nonEmptyLasts.every((l) => l.toLowerCase() === nonEmptyLasts[0].toLowerCase())
      ? nonEmptyLasts[0]
      : '';

  if (sharedLast) {
    return {
      displayName: `${firstNamesText} ${sharedLast}`,
      firstNamesText,
      lastNameText: sharedLast
    };
  }

  const uniqueLasts: string[] = [];
  const seenLasts = new Set<string>();
  nonEmptyLasts.forEach((l) => {
    const key = l.toLowerCase();
    if (!seenLasts.has(key)) {
      seenLasts.add(key);
      uniqueLasts.push(l);
    }
  });

  return {
    displayName: joinNaturalList(parsed.map((p) => p.full)),
    firstNamesText,
    lastNameText: uniqueLasts.length > 0 ? joinNaturalList(uniqueLasts) : firstNamesText
  };
};

export interface HouseholdContactGroup {
  id: string;
  players: Player[];
  phones: string[];
  displayName: string;
  firstNamesText: string;
  lastNameText: string;
}

/**
 * Groups players who share any normalized parent phone number into a single
 * household contact row while preserving roster order.
 */
export const groupPlayersByHousehold = (players: Player[]): HouseholdContactGroup[] => {
  const entries = players
    .map((player) => ({ player, phones: getPlayerPhones(player) }))
    .filter((item) => item.phones.length > 0);

  if (entries.length === 0) return [];

  const parent = entries.map((_, idx) => idx);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    if (ra < rb) parent[rb] = ra;
    else parent[ra] = rb;
  };

  const phoneOwner = new Map<string, number>();
  entries.forEach((entry, idx) => {
    entry.phones.forEach((phone) => {
      const key = phoneDedupeKey(phone) || phone.toLowerCase();
      if (!key) return;
      const existing = phoneOwner.get(key);
      if (existing === undefined) {
        phoneOwner.set(key, idx);
      } else {
        union(existing, idx);
      }
    });
  });

  const groupsByRoot = new Map<number, typeof entries>();
  entries.forEach((entry, idx) => {
    const root = find(idx);
    const list = groupsByRoot.get(root);
    if (list) list.push(entry);
    else groupsByRoot.set(root, [entry]);
  });

  const result: HouseholdContactGroup[] = [];
  for (const members of groupsByRoot.values()) {
    const groupPlayers = members.map((m) => m.player);
    const seenPhones = new Set<string>();
    const combinedPhones: string[] = [];
    members.forEach((m) => {
      m.phones.forEach((phone) => {
        const key = phoneDedupeKey(phone) || phone.toLowerCase();
        if (!key || seenPhones.has(key)) return;
        seenPhones.add(key);
        combinedPhones.push(phone);
      });
    });

    const nameParts = formatSiblingNames(groupPlayers.map((p) => p.name));
    result.push({
      id: groupPlayers.map((p) => p.id).join(','),
      players: groupPlayers,
      phones: combinedPhones,
      displayName: nameParts.displayName || groupPlayers[0].name,
      firstNamesText: nameParts.firstNamesText || groupPlayers[0].name,
      lastNameText: nameParts.lastNameText || groupPlayers[0].name
    });
  }

  return result;
};

export const buildPersonalizedCheckInMessage = (
  tpl: string,
  team: Team,
  playerName?: string | string[],
  rsvpUrl?: string
): string => {
  const base = attachRsvpLinkToMessage(applyTemplateTags(tpl, team, rsvpUrl), tpl, rsvpUrl);
  const nameList = Array.isArray(playerName) ? playerName : playerName ? [playerName] : [];
  const { displayName, firstNamesText, lastNameText } = formatSiblingNames(nameList);
  if (!displayName) return base;

  const isPlural = nameList.filter((n) => String(n || '').trim()).length > 1;
  let result = base;
  if (isPlural) {
    result = result.replace(
      /\b(is)([ \t]+)(?=(?:\[<\s*(?:First|Last|Full)\s*Name\s*\/?>\]|<\s*(?:First\s*Name|Last\s*Name|Full\s*Name|Player|Name)\s*\/?>|\[(?:First\s*Name|First|Last\s*Name|Last|Full\s*Name|Player\s*Name|Player|Name)\]|\{(?:FirstName|First|LastName|Last|FullName|PlayerName|Player|Name)\}))/gi,
      (_match, verb: string, space: string) => `${verb[0] === 'I' ? 'Are' : 'are'}${space}`
    );
  }

  return result
    .replace(
      /\[<\s*First\s*Name\s*\/?>\]|<\s*First\s*Name\s*\/?>|\[First\s*Name\]|\[First\]|\{FirstName\}|\{First\}/gi,
      firstNamesText
    )
    .replace(
      /\[<\s*Last\s*Name\s*\/?>\]|<\s*Last\s*Name\s*\/?>|\[Last\s*Name\]|\[Last\]|\{LastName\}|\{Last\}/gi,
      lastNameText || firstNamesText
    )
    .replace(
      /\[<\s*Full\s*Name\s*\/?>\]|<\s*Full\s*Name\s*\/?>|\[Full\s*Name\]|\[Player\s*Name\]|\[Player\]|\[Name\]|<\s*Player\s*\/?>|<\s*Name\s*\/?>|\{FullName\}|\{PlayerName\}|\{Player\}|\{Name\}/gi,
      displayName
    );
};

export const hasPlayerNameTag = (tpl: string): boolean =>
  /\[<\s*(?:First|Last|Full)\s*Name\s*\/?>\]|<\s*(?:First\s*Name|Last\s*Name|Full\s*Name|Player|Name)\s*\/?>|\[(?:First\s*Name|First|Last\s*Name|Last|Full\s*Name|Player\s*Name|Player|Name)\]|\{(?:FirstName|First|LastName|Last|FullName|PlayerName|Player|Name)\}/i.test(
    String(tpl || '')
  );

export const buildSmsHref = (phones: string[], body: string): string => {
  const seen = new Set<string>();
  const cleanPhones: string[] = [];
  phones.forEach((raw) => {
    const cleaned = sanitizeSmsNumber(raw);
    const key = phoneDedupeKey(cleaned) || cleaned;
    if (cleaned && !seen.has(key)) {
      seen.add(key);
      cleanPhones.push(cleaned);
    }
  });

  const recipients = cleanPhones.join(',');
  const encodedBody = encodeURIComponent(body || '');
  const isIOS =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  if (isIOS) {
    if (cleanPhones.length > 1) {
      return `sms:/open?addresses=${recipients}&body=${encodedBody}`;
    }
    return `sms:${recipients}&body=${encodedBody}`;
  }
  return `sms:${recipients}?body=${encodedBody}`;
};

export const isTeamInOffseason = (team: Team | null | undefined): boolean =>
  team?.seasonStatus === 'offseason';

export const isTeamInPracticeMode = (team: Team | null | undefined): boolean =>
  team?.seasonStatus === 'practice' || team?.id === CLUB_PRACTICE_TEAM_ID;

/**
 * Merges a list of players (from any JTT team or Matchplay session) into the shared
 * workspace-level Club Roster, preserving and deduplicating parent phone numbers
 * so player contacts survive season archiving and JTT/Matchplay switches.
 */
export const upsertPlayersIntoClubRoster = (
  existing: ClubRosterMember[] | undefined,
  players: Player[],
  defaultSquad?: string
): ClubRosterMember[] => {
  const byName = new Map<string, ClubRosterMember>();
  const order: string[] = [];

  (existing || []).forEach((member) => {
    const cleanName = String(member.name || '').trim().slice(0, 100);
    if (!cleanName) return;
    const key = normalizeMatchText(cleanName);
    if (!key) return;
    const phones = normalizePlayerPhones([
      ...(member.parentPhone ? [member.parentPhone] : []),
      ...(member.parentPhones || [])
    ]);
    const parentPhone = phones[0] || '';
    byName.set(key, {
      id: sanitizeFirestoreId(member.id, 'club'),
      name: cleanName,
      gender: member.gender === 'M' || member.gender === 'F' ? member.gender : '',
      ...(parentPhone ? { parentPhone } : {}),
      ...(phones.length > 1 ? { parentPhones: phones } : {}),
      ...(member.defaultSquad?.trim() ? { defaultSquad: member.defaultSquad.trim().slice(0, 60) } : {})
    });
    order.push(key);
  });

  const cleanDefaultSquad = String(defaultSquad || '').trim().slice(0, 60);

  players.forEach((p) => {
    const cleanName = String(p.name || '').trim().slice(0, 100);
    if (!cleanName) return;
    const key = normalizeMatchText(cleanName);
    if (!key) return;
    const srcPhones = getPlayerPhones(p);
    const prev = byName.get(key);
    const squadCandidate =
      cleanDefaultSquad ||
      (p.squadTag && p.squadTag !== 'Guest' ? p.squadTag.trim().slice(0, 60) : '');

    if (prev) {
      const mergedPhones = normalizePlayerPhones([
        ...(prev.parentPhone ? [prev.parentPhone] : []),
        ...(prev.parentPhones || []),
        ...srcPhones
      ]);
      const parentPhone = mergedPhones[0] || '';
      byName.set(key, {
        ...prev,
        name: cleanName,
        gender: p.gender === 'M' || p.gender === 'F' ? p.gender : prev.gender,
        ...(parentPhone ? { parentPhone } : {}),
        ...(mergedPhones.length > 1 ? { parentPhones: mergedPhones } : {}),
        ...(squadCandidate || prev.defaultSquad
          ? { defaultSquad: squadCandidate || prev.defaultSquad }
          : {})
      });
    } else {
      const parentPhone = srcPhones[0] || '';
      byName.set(key, {
        id: sanitizeFirestoreId(p.id, 'club'),
        name: cleanName,
        gender: p.gender === 'M' || p.gender === 'F' ? p.gender : '',
        ...(parentPhone ? { parentPhone } : {}),
        ...(srcPhones.length > 1 ? { parentPhones: srcPhones } : {}),
        ...(squadCandidate ? { defaultSquad: squadCandidate } : {})
      });
      order.push(key);
    }
  });

  return order
    .map((k) => byName.get(k)!)
    .slice(0, MAX_CLUB_ROSTER);
};

/**
 * Builds or refreshes the unified club-wide Matchplay (Practice) session by combining all
 * active JTT team rosters AND the shared Club Roster into a single deduplicated player pool.
 * Preserves existing matchplay details, courts, RSVP poll, per-player statuses,
 * and applies saved MatchplayPreset defaults for brand-new sessions.
 */
export const buildClubPracticeSession = (
  teams: Team[],
  existing?: Team | null,
  clubRoster?: ClubRosterMember[],
  preset?: MatchplayPreset
): Team => {
  const existingById = new Map<string, Player>();
  const existingByName = new Map<string, Player>();
  (existing?.players || []).forEach((p) => {
    existingById.set(p.id, p);
    const key = normalizeMatchText(p.name);
    if (key && !existingByName.has(key)) {
      existingByName.set(key, p);
    }
  });

  const mergedByName = new Map<string, { player: Player; tags: string[]; phones: string[] }>();
  const mergedOrder: string[] = [];
  const usedIds = new Set<string>();
  const matchedExistingIds = new Set<string>();

  const addSourcePlayer = (
    src: { id?: string; name: string; gender: string; phones: string[] },
    squadLabel: string
  ) => {
    const cleanName = String(src.name || '').trim() || 'Player';
    const nameKey = normalizeMatchText(cleanName) || src.id || uid('pp');
    const existingEntry = mergedByName.get(nameKey);

    if (existingEntry) {
      if (squadLabel && !existingEntry.tags.includes(squadLabel)) {
        existingEntry.tags.push(squadLabel);
      }
      if (!existingEntry.player.gender && src.gender) {
        existingEntry.player.gender = src.gender;
      }
      existingEntry.phones = normalizePlayerPhones([
        ...existingEntry.phones,
        ...src.phones
      ]);
      return;
    }

    const prevPracticePlayer = (src.id ? existingById.get(src.id) : undefined) || existingByName.get(nameKey);
    if (prevPracticePlayer) {
      matchedExistingIds.add(prevPracticePlayer.id);
    }

    let resolvedId = prevPracticePlayer?.id || src.id || uid('pp');
    if (usedIds.has(resolvedId)) {
      resolvedId = uid('pp');
    }
    usedIds.add(resolvedId);

    const status = prevPracticePlayer ? prevPracticePlayer.status : 'pending';
    const phones = normalizePlayerPhones([
      ...src.phones,
      ...(prevPracticePlayer ? getPlayerPhones(prevPracticePlayer) : [])
    ]);

    const nextPlayer: Player = {
      id: resolvedId,
      name: cleanName,
      gender: src.gender || prevPracticePlayer?.gender || '',
      status,
      available: status === 'in',
      ...(prevPracticePlayer?.availabilityWindow && status === 'in'
        ? { availabilityWindow: prevPracticePlayer.availabilityWindow }
        : {}),
      ...(prevPracticePlayer?.rsvpNote ? { rsvpNote: prevPracticePlayer.rsvpNote } : {}),
      ...(prevPracticePlayer?.rsvpUpdatedAtMs
        ? { rsvpUpdatedAtMs: prevPracticePlayer.rsvpUpdatedAtMs }
        : {}),
      ...(prevPracticePlayer?.practicePool
        ? { practicePool: prevPracticePlayer.practicePool }
        : {})
    };

    mergedByName.set(nameKey, {
      player: nextPlayer,
      tags: squadLabel ? [squadLabel] : [],
      phones
    });
    mergedOrder.push(nameKey);
  };

  teams.forEach((team) => {
    const cleanTeamName = String(team.name || '').trim().slice(0, 32);
    team.players.forEach((srcPlayer) => {
      addSourcePlayer(
        {
          id: srcPlayer.id,
          name: srcPlayer.name,
          gender: srcPlayer.gender,
          phones: getPlayerPhones(srcPlayer)
        },
        cleanTeamName
      );
    });
  });

  // Also include shared Club Roster members so Matchplay works even when 0 JTT teams are active
  (clubRoster || []).forEach((member) => {
    const phones = normalizePlayerPhones([
      ...(member.parentPhone ? [member.parentPhone] : []),
      ...(member.parentPhones || [])
    ]);
    addSourcePlayer(
      {
        id: member.id,
        name: member.name,
        gender: member.gender,
        phones
      },
      (member.defaultSquad || '').trim().slice(0, 32)
    );
  });

  const combinedPlayers: Player[] = mergedOrder.map((key) => {
    const entry = mergedByName.get(key)!;
    const squadTag = entry.tags.join(' · ').slice(0, 60);
    const parentPhone = entry.phones[0] || '';
    return {
      ...entry.player,
      ...(parentPhone ? { parentPhone } : {}),
      ...(entry.phones.length > 1 ? { parentPhones: entry.phones } : {}),
      ...(squadTag ? { squadTag } : {})
    };
  });

  // Preserve guest/extra players added directly in Matchplay Mode
  (existing?.players || []).forEach((p) => {
    if (matchedExistingIds.has(p.id)) return;
    const nameKey = normalizeMatchText(p.name);
    if (nameKey && mergedByName.has(nameKey)) return;
    let resolvedId = p.id;
    if (!resolvedId || usedIds.has(resolvedId)) {
      resolvedId = uid('pp');
    }
    usedIds.add(resolvedId);
    const phones = getPlayerPhones(p);
    const parentPhone = phones[0] || '';
    combinedPlayers.push({
      ...p,
      id: resolvedId,
      ...(parentPhone ? { parentPhone } : {}),
      ...(phones.length > 1 ? { parentPhones: phones } : {}),
      squadTag: p.squadTag?.trim() || 'Guest'
    });
  });

  const cappedPlayers = combinedPlayers.slice(0, 100);
  const validPlayerIds = new Set(cappedPlayers.map((p) => p.id));

  const fallbackTeam = teams[0];
  const existingInfo = existing?.matchInfo;
  const existingCi = (existingInfo?.checkInTime || '').trim().toUpperCase();
  const existingDt = (existingInfo?.doublesTime || '').trim().toUpperCase();
  const existingSt = (existingInfo?.singlesTime || '').trim().toUpperCase();
  const isLegacyJttTimes =
    Boolean(existingInfo) &&
    ((existingCi === '3:45 PM' && existingDt === '4:00 PM' && existingSt === '5:00 PM') ||
      existingCi === '2:45 PM');

  const effectivePreset = preset || DEFAULT_MATCHPLAY_PRESET;
  const matchInfo = existingInfo
    ? {
        ...existingInfo,
        ...(isLegacyJttTimes
          ? {
              checkInTime: effectivePreset.warmupTime || '3:00 PM',
              doublesTime: effectivePreset.r1Time || '3:30 PM',
              singlesTime: effectivePreset.r2Time || '4:00 PM'
            }
          : {})
      }
    : {
        date: '',
        opponent: effectivePreset.sessionLabel || '',
        location: effectivePreset.location || fallbackTeam?.matchInfo?.location || '',
        homeAway: 'Home' as const,
        checkInTime: effectivePreset.warmupTime ?? '3:00 PM',
        doublesTime: effectivePreset.r1Time || '3:30 PM',
        singlesTime: effectivePreset.r2Time || '4:00 PM',
        startTime: effectivePreset.startTime || '3:00 PM',
        endTime: effectivePreset.endTime || '5:00 PM',
        roundCount:
          effectivePreset.roundCount === 1 || effectivePreset.roundCount === 2 || effectivePreset.roundCount === 3
            ? effectivePreset.roundCount
            : 3,
        locked: false,
        lineupLocked: false
      };

  const courts =
    existing?.courts && existing.courts.length > 0
      ? existing.courts.map((c) => {
          const shaped = ensureCourtSlotShape(c, true);
          const upgradedRoundTime =
            isLegacyJttTimes && shaped.roundTime
              ? shaped.timeSlot === '3rd Hr'
                ? effectivePreset.r3Time || '4:30 PM'
                : shaped.timeSlot === '2nd Hr'
                  ? effectivePreset.r2Time || '4:00 PM'
                  : effectivePreset.r1Time || '3:30 PM'
              : shaped.roundTime;
          return {
            ...shaped,
            ...(upgradedRoundTime ? { roundTime: upgradedRoundTime } : {}),
            slots: shaped.slots.map((sid) => (sid && validPlayerIds.has(sid) ? sid : ''))
          };
        })
      : createDefaultCourts(true);

  return {
    id: CLUB_PRACTICE_TEAM_ID,
    name: existing?.name?.trim() || 'Club Practice',
    matchInfo,
    players: cappedPlayers,
    courts,
    history: [],
    deletedHistory: [],
    schedule: [],
    seasonStatus: 'practice',
    ...(existing?.rsvpPollId ? { rsvpPollId: existing.rsvpPollId } : {})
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

