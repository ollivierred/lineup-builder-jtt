import type { Court, CourtType, Player, Team, TimeSlot } from '../types';
import { uid } from './storage';
import { MAX_TEAM_COURTS, formatCourtMatchup, splitCourtSides } from './teamHelpers';

export const PRACTICE_ROUND_SLOTS: readonly TimeSlot[] = ['1st Hr', '2nd Hr', '3rd Hr'];

export const normalizePracticeRoundCount = (raw?: number | null): 1 | 2 | 3 => {
  if (raw === 1) return 1;
  if (raw === 2) return 2;
  return 3;
};

export const getPracticeRoundSlots = (roundCount?: number | null): readonly TimeSlot[] =>
  PRACTICE_ROUND_SLOTS.slice(0, normalizePracticeRoundCount(roundCount));

export interface PracticeRoundTimes {
  start: string;
  end: string;
  roundCount: 1 | 2 | 3;
  roundDurationMinutes: number;
  timeWindow: string;
  warmup: string;
  r1: string;
  r2: string;
  r3: string;
}

export interface PracticePoolStandingRow {
  playerId: string;
  name: string;
  squadTag?: string;
  matchesCompleted: number;
  scheduledMatches: number;
  wins: number;
  losses: number;
  ties: number;
  gamesWon: number;
  gamesLost: number;
}

export interface PracticePoolSummary {
  poolName: string;
  courtLabels: string[];
  players: Player[];
  courtsByRound: Record<TimeSlot, Court[]>;
  byesByRound: Record<TimeSlot, Player[]>;
  standings: PracticePoolStandingRow[];
  completedMatches: number;
  totalMatches: number;
}

export interface PracticeScorecardStats {
  completedMatches: number;
  totalMatches: number;
  roundStats: Array<{
    slot: TimeSlot;
    roundNumber: 1 | 2 | 3;
    time: string;
    completed: number;
    total: number;
  }>;
  pools: PracticePoolSummary[];
}

export const getPracticeRoundNumber = (slot: TimeSlot): 1 | 2 | 3 => {
  if (slot === '3rd Hr') return 3;
  if (slot === '2nd Hr') return 2;
  return 1;
};

export const getPracticeRoundLabel = (slot: TimeSlot): string =>
  `Round ${getPracticeRoundNumber(slot)}`;

export const parseClockMinutes = (raw?: string | null): number | null => {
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
    // Assume afternoon practice times for bare 1-7 hour inputs
    if (hours >= 1 && hours <= 7) hours += 12;
  }
  return hours * 60 + mins;
};

export const formatClockMinutes = (totalMins: number): string => {
  const normalized = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const hours12 = hours24 % 12 || 12;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  return `${hours12}:${String(mins).padStart(2, '0')} ${suffix}`;
};

export const DEFAULT_PRACTICE_TIMES = {
  checkInTime: '3:00 PM',
  doublesTime: '3:30 PM',
  singlesTime: '4:00 PM'
} as const;

export const PRACTICE_WARMUP_SUMMARY = 'Physical warm-up, serve & return, groundstrokes';

export const hasLegacyJttPracticeTimes = (
  matchInfo?: { checkInTime?: string; doublesTime?: string; singlesTime?: string } | null
): boolean => {
  if (!matchInfo) return false;
  const ci = (matchInfo.checkInTime || '').trim().toUpperCase();
  const dt = (matchInfo.doublesTime || '').trim().toUpperCase();
  const st = (matchInfo.singlesTime || '').trim().toUpperCase();
  if (ci === '3:45 PM' && dt === '4:00 PM' && st === '5:00 PM') return true;
  if (ci === '2:45 PM') return true;
  return false;
};

export const formatCompactClock = (raw?: string | null): string => {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const mins = parseClockMinutes(clean);
  if (mins == null) return clean.replace(/\s+(am|pm)$/i, (_, s: string) => s.toUpperCase());
  return formatClockMinutes(mins).replace(/\s+(AM|PM)$/, '$1');
};

export const extractStartClockFromText = (raw?: string | null): string => {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (parseClockMinutes(clean) != null) return formatClockMinutes(parseClockMinutes(clean)!);
  const rangeMatch = clean.match(/^(\d{1,2}(?::\d{2})?)\s*(am|pm)?\s*[-–—]\s*\d{1,2}(?::\d{2})?\s*(am|pm)?$/i);
  if (rangeMatch) {
    const startCandidate = `${rangeMatch[1]}${rangeMatch[2] || rangeMatch[3] ? ` ${rangeMatch[2] || rangeMatch[3]}` : ''}`;
    const mins = parseClockMinutes(startCandidate);
    if (mins != null) return formatClockMinutes(mins);
  }
  return '';
};

export const formatSessionTimeRange = (start?: string | null, end?: string | null): string => {
  const sClean = String(start || '').trim();
  const eClean = String(end || '').trim();
  if (!sClean && !eClean) return '';
  if (!eClean) return sClean;
  if (!sClean) return eClean;
  const sMins = parseClockMinutes(sClean);
  const eMins = parseClockMinutes(eClean);
  if (sMins != null && eMins != null) {
    const sFmt = formatClockMinutes(sMins);
    const eFmt = formatClockMinutes(eMins);
    const sSuffix = sFmt.slice(-2);
    const eSuffix = eFmt.slice(-2);
    if (sSuffix === eSuffix) {
      return `${sFmt.slice(0, -3)} - ${eFmt}`;
    }
    return `${sFmt} - ${eFmt}`;
  }
  return `${sClean} - ${eClean}`;
};

export const formatWarmupWindow = (warmup: string, _r1?: string): string => {
  return String(warmup || '').trim();
};

const parseWarmupRangeEndMinutes = (raw?: string | null): number | null => {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const rangeMatch = clean.match(
    /^\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*[-–—]\s*(\d{1,2}(?::\d{2})?)\s*(am|pm)?$/i
  );
  if (!rangeMatch) return null;
  const endCandidate = `${rangeMatch[1]}${rangeMatch[2] ? ` ${rangeMatch[2]}` : ''}`;
  return parseClockMinutes(endCandidate);
};

const parseWarmupDurationMinutes = (raw?: string | null): number | null => {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const durMatch = clean.match(/^(\d{1,3})\s*(?:m|min|mins|minute|minutes)$/i);
  if (!durMatch) return null;
  const mins = parseInt(durMatch[1], 10);
  return !Number.isNaN(mins) && mins >= 0 && mins <= 120 ? mins : null;
};

export const formatRoundDuration = (minutes: number): string => {
  const safe = Math.max(5, Math.round(minutes));
  return `${safe} min`;
};

export const getPracticeRoundTimes = (team: Team): PracticeRoundTimes => {
  const m = team.matchInfo;
  const isLegacyDefault = hasLegacyJttPracticeTimes(m);
  const roundCount = normalizePracticeRoundCount(m.roundCount);

  const warmup = isLegacyDefault
    ? DEFAULT_PRACTICE_TIMES.checkInTime
    : typeof m.checkInTime === 'string'
      ? m.checkInTime.trim()
      : DEFAULT_PRACTICE_TIMES.checkInTime;
  const r1 = isLegacyDefault
    ? DEFAULT_PRACTICE_TIMES.doublesTime
    : (m.doublesTime || '').trim() || DEFAULT_PRACTICE_TIMES.doublesTime;
  const r2 = isLegacyDefault
    ? DEFAULT_PRACTICE_TIMES.singlesTime
    : (m.singlesTime || '').trim() || DEFAULT_PRACTICE_TIMES.singlesTime;

  const r1Norm = formatCompactClock(r1);
  const r2Norm = formatCompactClock(r2);
  const hasStaleCourtTimes =
    isLegacyDefault ||
    team.courts.some((c) => {
      const rt = c.roundTime?.trim();
      if (!rt) return false;
      const rtNorm = formatCompactClock(rt);
      if (c.timeSlot === '1st Hr' && rtNorm !== r1Norm) return true;
      if (c.timeSlot === '2nd Hr' && rtNorm !== r2Norm) return true;
      return false;
    });

  const explicitR3 = hasStaleCourtTimes
    ? undefined
    : team.courts
        .find((c) => c.timeSlot === '3rd Hr' && typeof c.roundTime === 'string' && c.roundTime.trim())
        ?.roundTime?.trim();

  const r1Mins = parseClockMinutes(r1);
  const r2Mins = parseClockMinutes(r2);
  let gap = 30;
  if (r1Mins != null && r2Mins != null) {
    const diff = r2Mins - r1Mins;
    if (diff >= 15 && diff <= 90) gap = diff;
  }

  let finalR1 = r1;
  let finalR2 = r2;
  let finalR3 = explicitR3 || (r2Mins != null ? formatClockMinutes(r2Mins + gap) : '4:30 PM');

  const explicitStart = (m.startTime || '').trim();
  const explicitEnd = (m.endTime || '').trim();
  const explicitStartMins = parseClockMinutes(explicitStart);
  const explicitEndMins = parseClockMinutes(explicitEnd);
  const warmupRangeEndMins = parseWarmupRangeEndMinutes(warmup);
  const warmupDurationMins = parseWarmupDurationMinutes(warmup);

  const legacyLastRoundTime = roundCount === 1 ? finalR1 : roundCount === 2 ? finalR2 : finalR3;
  const legacyLastRoundMins = parseClockMinutes(legacyLastRoundTime);
  const fallbackStart = extractStartClockFromText(warmup) || extractStartClockFromText(finalR1) || '3:00 PM';
  const fallbackEnd = legacyLastRoundMins != null ? formatClockMinutes(legacyLastRoundMins + gap) : '5:00 PM';

  const effectiveStartMins = explicitStartMins ?? parseClockMinutes(fallbackStart);
  const effectiveEndMins = explicitEndMins ?? parseClockMinutes(fallbackEnd);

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
    finalR1 = formatClockMinutes(playStartMins);
    finalR2 = formatClockMinutes(playStartMins + roundStep);
    finalR3 = formatClockMinutes(playStartMins + roundStep * 2);
  }

  const start = explicitStart || fallbackStart;
  const end = explicitEnd || fallbackEnd;
  const timeWindow = formatSessionTimeRange(start, end);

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

export const getPracticeSlotTime = (team: Team, slot: TimeSlot, _court?: Court): string => {
  const times = getPracticeRoundTimes(team);
  if (slot === '3rd Hr') return times.r3;
  if (slot === '2nd Hr') return times.r2;
  return times.r1;
};

export const formatPracticeRoundStamp = (_team: Team, slot: TimeSlot, _court?: Court): string => {
  return getPracticeRoundLabel(slot);
};

export const formatPracticeScheduleLine = (team: Team): string => {
  const times = getPracticeRoundTimes(team);
  const warmupVal = formatWarmupWindow(times.warmup);
  const roundLabel = `${times.roundCount} ${times.roundCount === 1 ? 'round' : 'rounds'}`;
  const durationLabel = `${formatRoundDuration(times.roundDurationMinutes)} each`;
  const parts = [
    ...(warmupVal ? [`Warmup ${warmupVal}`] : []),
    roundLabel,
    durationLabel
  ];
  return parts.join(' · ');
};

export const getPoolLetterName = (index: number): string => {
  if (index >= 0 && index < 26) {
    return `Group ${String.fromCharCode(65 + index)}`;
  }
  return `Group ${index + 1}`;
};

export const comparePoolNames = (a: string, b: string): number => {
  const aMatch = a.match(/^(?:Group|Pool)\s+([A-Z]|\d+)$/i);
  const bMatch = b.match(/^(?:Group|Pool)\s+([A-Z]|\d+)$/i);
  if (aMatch && bMatch) {
    const aTok = aMatch[1].toUpperCase();
    const bTok = bMatch[1].toUpperCase();
    if (aTok.length === 1 && bTok.length === 1) return aTok.localeCompare(bTok);
    const aNum = parseInt(aTok, 10);
    const bNum = parseInt(bTok, 10);
    if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) return aNum - bNum;
  }
  return a.localeCompare(b);
};

export const hasPracticePoolStructure = (team: Team): boolean =>
  team.courts.some((c) => Boolean(c.poolName?.trim()) || c.timeSlot === '3rd Hr');

export const hasAssignedMatchplayPlayers = (team: Team): boolean =>
  team.courts.some((c) => Boolean(c.isDefaulted) || c.slots.some((s) => Boolean(s && s.trim())));

export const isMatchplayLineupComplete = (team: Team): boolean => {
  if (team.courts.length === 0) return false;
  if (!hasAssignedMatchplayPlayers(team)) return false;
  const validPlayerIds = new Set(team.players.map((p) => p.id));
  return team.courts.every((c) => {
    if (c.isDefaulted) return true;
    return (
      c.slots.length > 0 &&
      c.slots.every((slotId) => Boolean(slotId && validPlayerIds.has(slotId)))
    );
  });
};

function splitCountIntoPodSizes(count: number): number[] {
  if (count <= 0) return [];
  if (count <= 6) return [count];
  if (count === 7) return [4, 3];
  const pods: number[] = [];
  let rem = count;
  while (rem > 6) {
    if (rem === 7) {
      pods.push(4, 3);
      rem = 0;
    } else if (rem === 9) {
      pods.push(5, 4);
      rem = 0;
    } else if (rem === 10) {
      pods.push(6, 4);
      rem = 0;
    } else {
      pods.push(4);
      rem -= 4;
    }
  }
  if (rem > 0) pods.push(rem);
  return pods;
}

export function splitCountIntoExactGroups(count: number, targetGroupCount: number): number[] {
  if (count <= 0) return [];
  const maxGroups = Math.max(1, Math.floor(count / 2));
  const groups = Math.max(1, Math.min(Math.round(targetGroupCount), maxGroups));
  const base = Math.floor(count / groups);
  const remainder = count % groups;
  return Array.from({ length: groups }, (_, idx) => base + (idx < remainder ? 1 : 0));
}

export function estimateCourtsForGroupSize(count: number, format: 'Doubles' | 'Singles'): number {
  if (count < 2) return 0;
  if (format === 'Singles' || count <= 3) {
    return Math.max(1, Math.floor(count / 2));
  }
  if (count <= 5) return 1;
  if (count === 6) return 2;
  const doubles = Math.floor(count / 4);
  const singles = count % 4 >= 2 ? 1 : 0;
  return doubles + singles;
}

export function allocatePoolCourtCaps(
  naturalCourtsPerPool: number[],
  maxCourts: number
): number[] {
  if (maxCourts <= 0 || naturalCourtsPerPool.length === 0) {
    return [...naturalCourtsPerPool];
  }
  const totalNatural = naturalCourtsPerPool.reduce((sum, n) => sum + n, 0);
  if (totalNatural <= maxCourts) {
    return [...naturalCourtsPerPool];
  }

  const caps: number[] = naturalCourtsPerPool.map((nat) => (nat > 0 ? 1 : 0));
  let allocated = caps.reduce((sum, n) => sum + n, 0);
  if (allocated >= maxCourts) {
    return caps;
  }

  while (allocated < maxCourts) {
    let bestIdx = -1;
    let bestDeficit = 0;
    for (let i = 0; i < naturalCourtsPerPool.length; i++) {
      const deficit = naturalCourtsPerPool[i] - caps[i];
      if (deficit > bestDeficit) {
        bestDeficit = deficit;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    caps[bestIdx] += 1;
    allocated += 1;
  }

  return caps;
}

export function describePracticePoolPlan(
  count: number,
  format: 'Doubles' | 'Singles',
  roundCount = 3,
  allocatedCourts?: number
): string {
  const roundLabel = `${roundCount} ${roundCount === 1 ? 'round' : 'rounds'}`;
  if (count < 2) return 'Need at least 2 players';
  const naturalCourts = estimateCourtsForGroupSize(count, format);
  const effectiveCourts =
    typeof allocatedCourts === 'number' && allocatedCourts > 0
      ? Math.min(allocatedCourts, naturalCourts)
      : naturalCourts;

  if (format === 'Singles' || count <= 3) {
    if (effectiveCourts < naturalCourts) {
      const byes = Math.max(0, count - effectiveCourts * 2);
      const byeLabel = byes === 1 ? '1 rotating bye' : `${byes} rotating byes`;
      return `${effectiveCourts} Singles ${effectiveCourts === 1 ? 'court' : 'courts'} · ${roundLabel} · ${byeLabel}`;
    }
    if (count === 4) return `2 Singles courts · ${roundLabel} · 0 sit-outs`;
    if (count === 3) return `1 Singles court · ${roundLabel} round-robin`;
    if (count === 2) return `1 Singles court · ${roundLabel}`;
    const courts = Math.floor(count / 2);
    return `${courts} Singles ${courts === 1 ? 'court' : 'courts'} · ${roundLabel}`;
  }
  if (effectiveCourts < naturalCourts) {
    const doublesCourts = Math.min(effectiveCourts, Math.floor(count / 4));
    const singlesCourts =
      doublesCourts < effectiveCourts && count - doublesCourts * 4 >= 2 ? 1 : 0;
    const playing = doublesCourts * 4 + singlesCourts * 2;
    const byes = Math.max(0, count - playing);
    const byeLabel =
      byes === 0 ? '0 sit-outs' : byes === 1 ? '1 rotating bye' : `${byes} rotating byes`;
    const courtLabel =
      singlesCourts > 0
        ? `${doublesCourts}D + ${singlesCourts}S`
        : `${doublesCourts} Doubles ${doublesCourts === 1 ? 'court' : 'courts'}`;
    return `${courtLabel} · ${roundLabel} · ${byeLabel}`;
  }
  if (count === 4) {
    return roundCount > 1
      ? `1 Doubles court · ${roundCount} unique partners · 0 sit-outs`
      : '1 Doubles court · 0 sit-outs';
  }
  if (count === 5) return `1 Doubles court · ${roundLabel} · 1 rotating bye`;
  if (count === 6) return `1 Doubles + 1 Singles · all 6 play ${roundLabel}`;
  const d = Math.floor(count / 4);
  const s = count % 4 >= 2 ? 1 : 0;
  return `${d}D${s ? ` + ${s}S` : ''} · ${roundLabel} rotation`;
}

export interface PracticeGroupSuggestionOptions {
  defaultFormat?: 'Doubles' | 'Singles';
  preferredGroupSize?: number;
  maxCourts?: number;
  targetGroupCount?: number | null;
}

export interface PracticeGroupSuggestion {
  inCount: number;
  maxPlayableGroups: number;
  suggestedGroups: number;
  effectiveGroups: number;
  courtsNeeded: number;
  rawCourtsNeeded: number;
  groupSizes: number[];
  poolCourtCaps: number[];
  cappedByCourts: boolean;
  groupsExceedCourts: boolean;
  summary: string;
}

export function suggestPracticeGroupPlan(
  inCount: number,
  options: PracticeGroupSuggestionOptions = {}
): PracticeGroupSuggestion {
  const format: 'Doubles' | 'Singles' = options.defaultFormat === 'Singles' ? 'Singles' : 'Doubles';
  const prefSize =
    typeof options.preferredGroupSize === 'number' &&
    options.preferredGroupSize >= 2 &&
    options.preferredGroupSize <= 8
      ? Math.round(options.preferredGroupSize)
      : 4;
  const maxCourts =
    typeof options.maxCourts === 'number' && options.maxCourts > 0
      ? Math.round(options.maxCourts)
      : 0;

  if (inCount < 2) {
    return {
      inCount,
      maxPlayableGroups: 0,
      suggestedGroups: 0,
      effectiveGroups: 0,
      courtsNeeded: 0,
      rawCourtsNeeded: 0,
      groupSizes: [],
      poolCourtCaps: [],
      cappedByCourts: false,
      groupsExceedCourts: false,
      summary: 'Need at least 2 players IN'
    };
  }

  const maxPlayableGroups = Math.max(1, Math.floor(inCount / 2));
  const rawSuggested =
    prefSize === 4
      ? splitCountIntoPodSizes(inCount).length
      : Math.max(1, Math.min(maxPlayableGroups, Math.round(inCount / prefSize)));

  let suggestedCappedGroups = false;
  let suggestedGroups = rawSuggested;
  if (maxCourts > 0 && suggestedGroups > maxCourts) {
    suggestedGroups = Math.max(1, Math.min(maxPlayableGroups, maxCourts));
    suggestedCappedGroups = true;
  }

  const hasManualOverride =
    typeof options.targetGroupCount === 'number' && options.targetGroupCount > 0;
  const effectiveGroups = hasManualOverride
    ? Math.max(1, Math.min(maxPlayableGroups, Math.round(options.targetGroupCount!)))
    : suggestedGroups;

  const groupSizes =
    !hasManualOverride && !suggestedCappedGroups && prefSize === 4
      ? splitCountIntoPodSizes(inCount)
      : splitCountIntoExactGroups(inCount, effectiveGroups);

  const naturalCourtsPerPool = groupSizes.map((sz) => estimateCourtsForGroupSize(sz, format));
  const rawCourtsNeeded = naturalCourtsPerPool.reduce((sum, n) => sum + n, 0);
  const poolCourtCaps = allocatePoolCourtCaps(naturalCourtsPerPool, maxCourts);
  const groupsExceedCourts = maxCourts > 0 && effectiveGroups > maxCourts;
  const courtsNeeded =
    maxCourts > 0 ? Math.min(rawCourtsNeeded, maxCourts) : rawCourtsNeeded;
  const cappedByCourts =
    maxCourts > 0 &&
    (rawCourtsNeeded > maxCourts || (!hasManualOverride && suggestedCappedGroups));

  const uniqueSizes = Array.from(new Set(groupSizes));
  const sizeDesc =
    uniqueSizes.length === 1
      ? `${uniqueSizes[0]} per group`
      : `${Math.min(...groupSizes)}–${Math.max(...groupSizes)} per group`;

  const groupWord = effectiveGroups === 1 ? 'group' : 'groups';
  const courtWord = courtsNeeded === 1 ? 'court' : 'courts';
  const summary = `${effectiveGroups} ${groupWord} (${sizeDesc}) · ${courtsNeeded} ${courtWord}`;

  return {
    inCount,
    maxPlayableGroups,
    suggestedGroups,
    effectiveGroups,
    courtsNeeded,
    rawCourtsNeeded,
    groupSizes,
    poolCourtCaps,
    cappedByCourts,
    groupsExceedCourts,
    summary
  };
}

function shuffleCopy<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface AssignPracticePoolsOptions {
  targetGroupCount?: number | null;
  preferredGroupSize?: number;
  maxCourts?: number;
  defaultFormat?: 'Doubles' | 'Singles';
  deterministic?: boolean;
}

/**
 * Assigns checked-in players into balanced pods for multi-round matchplay.
 * - 'by-squad': keeps JTT squad/age tiers together so matches stay competitive.
 * - 'mix-all': distributes checked-in players into balanced groups.
 * When targetGroupCount / preferredGroupSize / maxCourts are provided, honors that exact group plan.
 */
export const assignSuggestedPracticePools = (
  players: Player[],
  mode: 'by-squad' | 'mix-all' = 'by-squad',
  options?: AssignPracticePoolsOptions
): Player[] => {
  const inPlayers = players.filter((p) => p.status === 'in');
  if (inPlayers.length === 0) {
    return players.map((p) => {
      if (!p.practicePool) return p;
      const next = { ...p };
      delete next.practicePool;
      return next;
    });
  }

  const hasExplicitPlan = Boolean(
    options &&
      ((typeof options.targetGroupCount === 'number' && options.targetGroupCount > 0) ||
        (typeof options.maxCourts === 'number' && options.maxCourts > 0) ||
        (typeof options.preferredGroupSize === 'number' && options.preferredGroupSize !== 4))
  );

  const buckets: Player[][] = [];

  if (hasExplicitPlan) {
    const plan = suggestPracticeGroupPlan(inPlayers.length, options);
    const ordered =
      mode === 'mix-all'
        ? options?.deterministic
          ? [...inPlayers]
          : shuffleCopy(inPlayers)
        : (() => {
            const squadOrder: string[] = [];
            const bySquad = new Map<string, Player[]>();
            inPlayers.forEach((p) => {
              const key = (p.squadTag || '').trim() || 'Club';
              if (!bySquad.has(key)) {
                bySquad.set(key, []);
                squadOrder.push(key);
              }
              bySquad.get(key)!.push(p);
            });
            return squadOrder.flatMap((key) => bySquad.get(key) || []);
          })();

    let cursor = 0;
    plan.groupSizes.forEach((sz) => {
      buckets.push(ordered.slice(cursor, cursor + sz));
      cursor += sz;
    });
  } else if (mode === 'mix-all') {
    const ordered = options?.deterministic ? [...inPlayers] : shuffleCopy(inPlayers);
    const sizes = splitCountIntoPodSizes(ordered.length);
    let cursor = 0;
    sizes.forEach((sz) => {
      buckets.push(ordered.slice(cursor, cursor + sz));
      cursor += sz;
    });
  } else {
    const squadOrder: string[] = [];
    const bySquad = new Map<string, Player[]>();
    inPlayers.forEach((p) => {
      const key = (p.squadTag || '').trim() || 'Club';
      if (!bySquad.has(key)) {
        bySquad.set(key, []);
        squadOrder.push(key);
      }
      bySquad.get(key)!.push(p);
    });

    const looseSingles: Player[] = [];
    squadOrder.forEach((key) => {
      const group = bySquad.get(key) || [];
      if (group.length === 1) {
        looseSingles.push(group[0]);
        return;
      }
      const sizes = splitCountIntoPodSizes(group.length);
      let cursor = 0;
      sizes.forEach((sz) => {
        buckets.push(group.slice(cursor, cursor + sz));
        cursor += sz;
      });
    });

    // Absorb any 1-player squad into the smallest existing bucket (or a shared bucket)
    looseSingles.forEach((solo) => {
      if (buckets.length === 0) {
        buckets.push([solo]);
      } else {
        let smallestIdx = 0;
        for (let i = 1; i < buckets.length; i++) {
          if (buckets[i].length < buckets[smallestIdx].length) {
            smallestIdx = i;
          }
        }
        buckets[smallestIdx].push(solo);
      }
    });
  }

  const poolByPlayerId = new Map<string, string>();
  buckets.forEach((bucket, idx) => {
    const poolName = getPoolLetterName(idx);
    bucket.forEach((p) => poolByPlayerId.set(p.id, poolName));
  });

  return players.map((p) => {
    const assigned = poolByPlayerId.get(p.id);
    if (assigned) {
      return { ...p, practicePool: assigned };
    }
    if (p.practicePool) {
      const next = { ...p };
      delete next.practicePool;
      return next;
    }
    return p;
  });
};

interface RoundMatchSpec {
  type: CourtType;
  slots: string[];
  courtOffset: number;
}

function generatePoolRoundSchedule(
  playerIds: string[],
  preferredFormat: 'Doubles' | 'Singles',
  maxPoolCourts?: number
): { rounds: [RoundMatchSpec[], RoundMatchSpec[], RoundMatchSpec[]]; courtsNeeded: number } {
  const n = playerIds.length;
  if (n < 2) {
    return { rounds: [[], [], []], courtsNeeded: 0 };
  }

  const naturalCourts = estimateCourtsForGroupSize(n, preferredFormat);
  const courtCap =
    typeof maxPoolCourts === 'number' && maxPoolCourts > 0
      ? Math.min(Math.round(maxPoolCourts), naturalCourts)
      : naturalCourts;
  const pairKey = (x: string, y: string) => (x < y ? `${x}::${y}` : `${y}::${x}`);

  // Singles-only pools (2, 3, 4, or 5+ players)
  if (preferredFormat === 'Singles' || n <= 3) {
    if (n === 2) {
      const [a, b] = playerIds;
      return {
        courtsNeeded: 1,
        rounds: [
          [{ type: 'Singles', slots: [a, b], courtOffset: 0 }],
          [{ type: 'Singles', slots: [a, b], courtOffset: 0 }],
          [{ type: 'Singles', slots: [a, b], courtOffset: 0 }]
        ]
      };
    }
    if (n === 3) {
      const [a, b, c] = playerIds;
      return {
        courtsNeeded: 1,
        rounds: [
          [{ type: 'Singles', slots: [a, b], courtOffset: 0 }],
          [{ type: 'Singles', slots: [a, c], courtOffset: 0 }],
          [{ type: 'Singles', slots: [b, c], courtOffset: 0 }]
        ]
      };
    }
    if (courtCap < naturalCourts) {
      // Capped Singles rotation: schedule at most `courtCap` simultaneous matches per round
      // with fair play-count balancing and minimal repeat opponents across all 3 rounds.
      const playedCount = new Map<string, number>();
      const opponentHistory = new Set<string>();
      playerIds.forEach((id) => playedCount.set(id, 0));

      const rounds: RoundMatchSpec[][] = [];
      for (let r = 0; r < 3; r++) {
        const rotated = playerIds.map((_, idx) => playerIds[(idx + r) % n]);
        rotated.sort((x, y) => (playedCount.get(x) || 0) - (playedCount.get(y) || 0));
        const active = rotated.slice(0, courtCap * 2);
        const remaining = [...active];
        const matches: RoundMatchSpec[] = [];
        let offset = 0;

        while (remaining.length >= 2 && offset < courtCap) {
          const p0 = remaining.shift()!;
          let oppIdx = remaining.findIndex((cand) => !opponentHistory.has(pairKey(p0, cand)));
          if (oppIdx < 0) oppIdx = 0;
          const p1 = remaining.splice(oppIdx, 1)[0];
          opponentHistory.add(pairKey(p0, p1));
          playedCount.set(p0, (playedCount.get(p0) || 0) + 1);
          playedCount.set(p1, (playedCount.get(p1) || 0) + 1);
          matches.push({ type: 'Singles', slots: [p0, p1], courtOffset: offset++ });
        }
        rounds.push(matches);
      }

      return {
        courtsNeeded: courtCap,
        rounds: rounds as [RoundMatchSpec[], RoundMatchSpec[], RoundMatchSpec[]]
      };
    }
    if (n === 4) {
      const [a, b, c, d] = playerIds;
      return {
        courtsNeeded: 2,
        rounds: [
          [
            { type: 'Singles', slots: [a, b], courtOffset: 0 },
            { type: 'Singles', slots: [c, d], courtOffset: 1 }
          ],
          [
            { type: 'Singles', slots: [a, c], courtOffset: 0 },
            { type: 'Singles', slots: [b, d], courtOffset: 1 }
          ],
          [
            { type: 'Singles', slots: [a, d], courtOffset: 0 },
            { type: 'Singles', slots: [b, c], courtOffset: 1 }
          ]
        ]
      };
    }
    // Circle method round-robin for 5+ singles players across 3 rounds
    const ring = n % 2 === 0 ? [...playerIds] : [...playerIds, ''];
    const half = ring.length / 2;
    const rounds: RoundMatchSpec[][] = [];
    for (let r = 0; r < 3; r++) {
      const matches: RoundMatchSpec[] = [];
      let offset = 0;
      for (let i = 0; i < half; i++) {
        const pA = ring[i];
        const pB = ring[ring.length - 1 - i];
        if (pA && pB) {
          matches.push({ type: 'Singles', slots: [pA, pB], courtOffset: offset++ });
        }
      }
      rounds.push(matches);
      // Rotate all elements except index 0
      const last = ring.pop()!;
      ring.splice(1, 0, last);
    }
    return {
      courtsNeeded: Math.max(1, Math.floor(n / 2)),
      rounds: rounds as [RoundMatchSpec[], RoundMatchSpec[], RoundMatchSpec[]]
    };
  }

  // Exact 4-player Doubles pool: every player partners with each of the other 3 once (0 sit-outs)
  if (n === 4) {
    const [a, b, c, d] = playerIds;
    return {
      courtsNeeded: 1,
      rounds: [
        [{ type: 'Doubles', slots: [a, b, c, d], courtOffset: 0 }],
        [{ type: 'Doubles', slots: [a, c, b, d], courtOffset: 0 }],
        [{ type: 'Doubles', slots: [a, d, b, c], courtOffset: 0 }]
      ]
    };
  }

  // Exact 5-player Doubles pool: 1 rotating bye per round, zero repeated partners
  if (n === 5) {
    const [a, b, c, d, e] = playerIds;
    return {
      courtsNeeded: 1,
      rounds: [
        [{ type: 'Doubles', slots: [a, b, c, d], courtOffset: 0 }],
        [{ type: 'Doubles', slots: [a, c, b, e], courtOffset: 0 }],
        [{ type: 'Doubles', slots: [a, e, b, d], courtOffset: 0 }]
      ]
    };
  }

  // Exact 6-player Pool (uncapped): 1 Doubles + 1 Singles per round -> ALL 6 play all 3 rounds
  if (n === 6 && courtCap >= 2) {
    const [a, b, c, d, e, f] = playerIds;
    return {
      courtsNeeded: 2,
      rounds: [
        [
          { type: 'Doubles', slots: [a, b, c, d], courtOffset: 0 },
          { type: 'Singles', slots: [e, f], courtOffset: 1 }
        ],
        [
          { type: 'Doubles', slots: [a, e, c, f], courtOffset: 0 },
          { type: 'Singles', slots: [b, d], courtOffset: 1 }
        ],
        [
          { type: 'Doubles', slots: [b, f, d, e], courtOffset: 0 },
          { type: 'Singles', slots: [a, c], courtOffset: 1 }
        ]
      ]
    };
  }

  // 6 (capped) or 7+ players in one pool: pack Doubles courts (up to courtCap) + optional Singles court
  const doublesPerRound = Math.min(courtCap, Math.floor(n / 4));
  const hasSinglesCourt = doublesPerRound < courtCap && n - doublesPerRound * 4 >= 2;
  const courtsNeeded = doublesPerRound + (hasSinglesCourt ? 1 : 0);
  const partnerHistory = new Set<string>();
  const playedCount = new Map<string, number>();
  playerIds.forEach((id) => playedCount.set(id, 0));

  const rounds: RoundMatchSpec[][] = [];
  for (let r = 0; r < 3; r++) {
    // Prioritize players with fewest matches played so far, rotated by round index
    const rotated = playerIds.map((_, idx) => playerIds[(idx + r * 2) % n]);
    rotated.sort((x, y) => (playedCount.get(x) || 0) - (playedCount.get(y) || 0));

    const active = rotated.slice(0, doublesPerRound * 4 + (hasSinglesCourt ? 2 : 0));
    const remaining = [...active];
    const matches: RoundMatchSpec[] = [];
    let offset = 0;

    for (let dIdx = 0; dIdx < doublesPerRound; dIdx++) {
      const p0 = remaining.shift()!;
      // Choose a partner for p0 who hasn't partnered with p0 yet if possible
      let partnerIdx = remaining.findIndex((cand) => !partnerHistory.has(pairKey(p0, cand)));
      if (partnerIdx < 0) partnerIdx = 0;
      const p1 = remaining.splice(partnerIdx, 1)[0];

      const p2 = remaining.shift()!;
      let oppPartnerIdx = remaining.findIndex((cand) => !partnerHistory.has(pairKey(p2, cand)));
      if (oppPartnerIdx < 0) oppPartnerIdx = 0;
      const p3 = remaining.splice(oppPartnerIdx, 1)[0];

      partnerHistory.add(pairKey(p0, p1));
      partnerHistory.add(pairKey(p2, p3));
      [p0, p1, p2, p3].forEach((id) => playedCount.set(id, (playedCount.get(id) || 0) + 1));

      matches.push({ type: 'Doubles', slots: [p0, p1, p2, p3], courtOffset: offset++ });
    }

    if (hasSinglesCourt && remaining.length >= 2) {
      const s0 = remaining.shift()!;
      let s1Idx = remaining.findIndex((cand) => !partnerHistory.has(pairKey(s0, cand)));
      if (s1Idx < 0) s1Idx = 0;
      const s1 = remaining.splice(s1Idx, 1)[0];
      partnerHistory.add(pairKey(s0, s1));
      [s0, s1].forEach((id) => playedCount.set(id, (playedCount.get(id) || 0) + 1));
      matches.push({ type: 'Singles', slots: [s0, s1], courtOffset: offset++ });
    }

    rounds.push(matches);
  }

  return {
    courtsNeeded,
    rounds: rounds as [RoundMatchSpec[], RoundMatchSpec[], RoundMatchSpec[]]
  };
}

export interface BuildPracticePoolsOptions {
  playersOverride?: Player[];
  poolFormats?: Record<string, 'Doubles' | 'Singles'>;
  defaultFormat?: 'Doubles' | 'Singles';
  poolStyle?: 'by-squad' | 'mix-all';
  targetGroupCount?: number | null;
  preferredGroupSize?: number;
  maxCourts?: number;
  shuffleWithinPools?: boolean;
  ignoreExistingCourtFormats?: boolean;
  round3TimeOverride?: string;
}

/**
 * Generates a full multi-round pool-based practice schedule.
 * Each pool stays on its own court(s) across all rounds.
 */
export const buildPracticePoolCourts = (
  team: Team,
  options: BuildPracticePoolsOptions = {}
): { players: Player[]; courts: Court[]; poolNames: string[] } => {
  let workingPlayers = options.playersOverride
    ? options.playersOverride.map((p) => ({ ...p }))
    : team.players.map((p) => ({ ...p }));

  const inPlayers = workingPlayers.filter((p) => p.status === 'in');
  if (inPlayers.length === 0) {
    return { players: workingPlayers, courts: [], poolNames: [] };
  }

  const anyAssigned = inPlayers.some((p) => Boolean(p.practicePool?.trim()));
  if (!anyAssigned) {
    workingPlayers = assignSuggestedPracticePools(
      workingPlayers,
      options.poolStyle || 'by-squad',
      {
        targetGroupCount: options.targetGroupCount,
        preferredGroupSize: options.preferredGroupSize,
        maxCourts: options.maxCourts,
        defaultFormat: options.defaultFormat
      }
    );
  }

  // Group checked-in players by pool name
  const poolMap = new Map<string, Player[]>();
  const unassignedIn: Player[] = [];
  workingPlayers
    .filter((p) => p.status === 'in')
    .forEach((p) => {
      const pool = (p.practicePool || '').trim();
      if (!pool) {
        unassignedIn.push(p);
      } else {
        if (!poolMap.has(pool)) poolMap.set(pool, []);
        poolMap.get(pool)!.push(p);
      }
    });

  // Place any newly checked-in players without a pool into the smallest pool (or Group A)
  if (unassignedIn.length > 0) {
    const existingNames = Array.from(poolMap.keys()).sort(comparePoolNames);
    const updatedById = new Map<string, string>();
    unassignedIn.forEach((p) => {
      if (existingNames.length === 0) {
        const first = getPoolLetterName(0);
        poolMap.set(first, [p]);
        existingNames.push(first);
        updatedById.set(p.id, first);
      } else {
        let best = existingNames[0];
        existingNames.forEach((name) => {
          if ((poolMap.get(name)?.length || 0) < (poolMap.get(best)?.length || 0)) {
            best = name;
          }
        });
        poolMap.get(best)!.push(p);
        updatedById.set(p.id, best);
      }
    });
    workingPlayers = workingPlayers.map((p) =>
      updatedById.has(p.id) ? { ...p, practicePool: updatedById.get(p.id) } : p
    );
  }

  const poolNames = Array.from(poolMap.keys()).sort(comparePoolNames);
  const times = getPracticeRoundTimes(team);
  const roundTimes: Record<TimeSlot, string> = {
    '1st Hr': times.r1,
    '2nd Hr': times.r2,
    '3rd Hr': (options.round3TimeOverride || '').trim() || times.r3
  };

  const fallbackFormat: 'Doubles' | 'Singles' =
    options.defaultFormat === 'Singles' ? 'Singles' : 'Doubles';

  // Detect existing format per pool if not explicitly passed
  const inferredFormats: Record<string, 'Doubles' | 'Singles'> = {};
  poolNames.forEach((poolName) => {
    if (options.ignoreExistingCourtFormats) {
      inferredFormats[poolName] = fallbackFormat;
      return;
    }
    const existingCourts = team.courts.filter((c) => c.poolName === poolName);
    if (existingCourts.length > 0 && existingCourts.every((c) => c.type === 'Singles')) {
      inferredFormats[poolName] = 'Singles';
    } else if (existingCourts.length > 0) {
      inferredFormats[poolName] = 'Doubles';
    } else {
      inferredFormats[poolName] = fallbackFormat;
    }
  });

  const maxCourtsCap =
    typeof options.maxCourts === 'number' && options.maxCourts > 0
      ? Math.round(options.maxCourts)
      : 0;

  const playablePools = poolNames
    .map((poolName) => {
      const members = poolMap.get(poolName) || [];
      const pref = options.poolFormats?.[poolName] || inferredFormats[poolName] || fallbackFormat;
      return { poolName, members, pref };
    })
    .filter((entry) => entry.members.length >= 2);

  const naturalCourtCounts = playablePools.map((entry) =>
    estimateCourtsForGroupSize(entry.members.length, entry.pref)
  );
  const poolCaps = allocatePoolCourtCaps(naturalCourtCounts, maxCourtsCap);

  const nextCourts: Court[] = [];

  if (maxCourtsCap > 0 && playablePools.length > maxCourtsCap) {
    // Fewer physical courts than groups: each group uses 1 court and rotates fairly across rounds.
    const schedules = playablePools.map((entry) => {
      const orderedIds = options.shuffleWithinPools
        ? shuffleCopy(entry.members.map((p) => p.id))
        : entry.members.map((p) => p.id);
      return {
        poolName: entry.poolName,
        schedule: generatePoolRoundSchedule(orderedIds, entry.pref, 1),
        nextRoundIdx: 0
      };
    });

    for (let rIdx = 0; rIdx < times.roundCount; rIdx++) {
      const slot = PRACTICE_ROUND_SLOTS[rIdx];
      for (let cIdx = 0; cIdx < maxCourtsCap; cIdx++) {
        if (nextCourts.length >= MAX_TEAM_COURTS) break;
        const poolItem = schedules[(rIdx * maxCourtsCap + cIdx) % schedules.length];
        const roundMatches = poolItem.schedule.rounds[poolItem.nextRoundIdx % 3];
        poolItem.nextRoundIdx += 1;
        const spec = roundMatches[0];
        if (!spec) continue;
        const courtNum = cIdx + 1;
        const formatShort = spec.type === 'Singles' ? 'Singles' : 'Doubles';
        nextCourts.push({
          id: uid('crt'),
          type: spec.type,
          label: `Court ${courtNum} · ${formatShort}`,
          timeSlot: slot,
          slots: spec.slots,
          oppNames: Array.from({ length: spec.type === 'Singles' ? 1 : 2 }, () => ''),
          ourScore: '',
          oppScore: '',
          ourTb: '',
          oppTb: '',
          showTb: false,
          poolName: poolItem.poolName,
          roundTime: roundTimes[slot]
        });
      }
    }
  } else {
    let nextCourtNumber = 1;

    playablePools.forEach((entry, idx) => {
      const orderedIds = options.shuffleWithinPools
        ? shuffleCopy(entry.members.map((p) => p.id))
        : entry.members.map((p) => p.id);

      const poolCap = maxCourtsCap > 0 ? poolCaps[idx] : undefined;
      const { rounds, courtsNeeded } = generatePoolRoundSchedule(orderedIds, entry.pref, poolCap);
      if (courtsNeeded === 0) return;

      const baseCourtNum = nextCourtNumber;
      nextCourtNumber += courtsNeeded;

      for (let rIdx = 0; rIdx < times.roundCount; rIdx++) {
        const slot = PRACTICE_ROUND_SLOTS[rIdx];
        const roundMatches = rounds[rIdx];
        for (const spec of roundMatches) {
          if (nextCourts.length >= MAX_TEAM_COURTS) break;
          const courtNum = baseCourtNum + spec.courtOffset;
          const formatShort = spec.type === 'Singles' ? 'Singles' : 'Doubles';
          nextCourts.push({
            id: uid('crt'),
            type: spec.type,
            label: `Court ${courtNum} · ${formatShort}`,
            timeSlot: slot,
            slots: spec.slots,
            oppNames: Array.from({ length: spec.type === 'Singles' ? 1 : 2 }, () => ''),
            ourScore: '',
            oppScore: '',
            ourTb: '',
            oppTb: '',
            showTb: false,
            poolName: entry.poolName,
            roundTime: roundTimes[slot]
          });
        }
      }
    });
  }

  return { players: workingPlayers, courts: nextCourts, poolNames };
};

export const getPracticePoolNames = (team: Team): string[] => {
  const names = new Set<string>();
  team.courts.forEach((c) => {
    if (c.poolName?.trim()) names.add(c.poolName.trim());
  });
  team.players.forEach((p) => {
    if (p.status === 'in' && p.practicePool?.trim()) names.add(p.practicePool.trim());
  });
  return Array.from(names).sort(comparePoolNames);
};

export const getPracticePoolByes = (team: Team, poolName: string, slot: TimeSlot): Player[] => {
  const poolPlayers = team.players.filter(
    (p) => p.status === 'in' && (p.practicePool || '').trim() === poolName
  );
  if (poolPlayers.length === 0) return [];
  const activeIds = new Set<string>();
  team.courts
    .filter((c) => !c.isDefaulted && c.timeSlot === slot && (c.poolName || '').trim() === poolName)
    .forEach((c) => c.slots.forEach((pid) => pid && activeIds.add(pid)));
  return poolPlayers.filter((p) => !activeIds.has(p.id));
};

export const computePracticeScorecardStats = (team: Team): PracticeScorecardStats => {
  const times = getPracticeRoundTimes(team);
  const roundTimeMap: Record<TimeSlot, string> = {
    '1st Hr': times.r1,
    '2nd Hr': times.r2,
    '3rd Hr': times.r3
  };

  const isScored = (c: Court) =>
    !c.isDefaulted && c.ourScore.trim().length > 0 && c.oppScore.trim().length > 0;

  const activeCourts = team.courts.filter((c) => !c.isDefaulted);
  const completedMatches = activeCourts.filter(isScored).length;
  const totalMatches = activeCourts.length;

  const roundStats = PRACTICE_ROUND_SLOTS.map((slot) => {
    const slotCourts = activeCourts.filter((c) => c.timeSlot === slot);
    return {
      slot,
      roundNumber: getPracticeRoundNumber(slot),
      time: slotCourts.find((c) => c.roundTime?.trim())?.roundTime?.trim() || roundTimeMap[slot],
      completed: slotCourts.filter(isScored).length,
      total: slotCourts.length
    };
  }).filter((r) => r.total > 0);

  const poolNames = getPracticePoolNames(team);
  const pools: PracticePoolSummary[] = poolNames.map((poolName) => {
    const poolCourts = team.courts.filter((c) => (c.poolName || '').trim() === poolName);
    const poolPlayerMap = new Map<string, Player>();

    team.players
      .filter((p) => p.status === 'in' && (p.practicePool || '').trim() === poolName)
      .forEach((p) => poolPlayerMap.set(p.id, p));

    poolCourts.forEach((c) => {
      c.slots.forEach((pid) => {
        if (!pid || poolPlayerMap.has(pid)) return;
        const found = team.players.find((p) => p.id === pid);
        if (found) poolPlayerMap.set(pid, found);
      });
    });

    const poolPlayers = Array.from(poolPlayerMap.values());
    const courtsByRound: Record<TimeSlot, Court[]> = {
      '1st Hr': poolCourts.filter((c) => c.timeSlot === '1st Hr'),
      '2nd Hr': poolCourts.filter((c) => c.timeSlot === '2nd Hr'),
      '3rd Hr': poolCourts.filter((c) => c.timeSlot === '3rd Hr')
    };
    const byesByRound: Record<TimeSlot, Player[]> = {
      '1st Hr': getPracticePoolByes(team, poolName, '1st Hr'),
      '2nd Hr': getPracticePoolByes(team, poolName, '2nd Hr'),
      '3rd Hr': getPracticePoolByes(team, poolName, '3rd Hr')
    };

    const courtLabelSet = new Set<string>();
    poolCourts.forEach((c) => {
      const base = c.label.split('·')[0]?.trim() || c.label.trim();
      if (base) courtLabelSet.add(base);
    });

    const standingMap = new Map<string, PracticePoolStandingRow>();
    poolPlayers.forEach((p) => {
      standingMap.set(p.id, {
        playerId: p.id,
        name: p.name,
        squadTag: p.squadTag,
        matchesCompleted: 0,
        scheduledMatches: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        gamesWon: 0,
        gamesLost: 0
      });
    });

    poolCourts.forEach((c) => {
      if (c.isDefaulted) return;
      const { sideA, sideB } = splitCourtSides(c, team);
      const aIds = sideA.filter(Boolean);
      const bIds = sideB.filter(Boolean);

      [...aIds, ...bIds].forEach((pid) => {
        const row = standingMap.get(pid);
        if (row) row.scheduledMatches += 1;
      });

      const aScore = parseInt(c.ourScore, 10);
      const bScore = parseInt(c.oppScore, 10);
      if (Number.isNaN(aScore) || Number.isNaN(bScore)) return;

      aIds.forEach((pid) => {
        const row = standingMap.get(pid);
        if (!row) return;
        row.matchesCompleted += 1;
        row.gamesWon += aScore;
        row.gamesLost += bScore;
        if (aScore > bScore) row.wins += 1;
        else if (aScore < bScore) row.losses += 1;
        else row.ties += 1;
      });
      bIds.forEach((pid) => {
        const row = standingMap.get(pid);
        if (!row) return;
        row.matchesCompleted += 1;
        row.gamesWon += bScore;
        row.gamesLost += aScore;
        if (bScore > aScore) row.wins += 1;
        else if (bScore < aScore) row.losses += 1;
        else row.ties += 1;
      });
    });

    const standings = Array.from(standingMap.values()).sort((a, b) => {
      if (b.gamesWon !== a.gamesWon) return b.gamesWon - a.gamesWon;
      if (b.wins !== a.wins) return b.wins - a.wins;
      const diffB = b.gamesWon - b.gamesLost;
      const diffA = a.gamesWon - a.gamesLost;
      if (diffB !== diffA) return diffB - diffA;
      return a.name.localeCompare(b.name);
    });

    const poolActive = poolCourts.filter((c) => !c.isDefaulted);
    return {
      poolName,
      courtLabels: Array.from(courtLabelSet),
      players: poolPlayers,
      courtsByRound,
      byesByRound,
      standings,
      completedMatches: poolActive.filter(isScored).length,
      totalMatches: poolActive.length
    };
  });

  return {
    completedMatches,
    totalMatches,
    roundStats,
    pools
  };
};

export const getPlayerPracticeGroups = (team: Team, players: Player[]): string[] => {
  const groups = new Set<string>();
  const validCourtGroups = new Set<string>();
  team.courts.forEach((c) => {
    const clean = (c.poolName || '').trim();
    if (clean) validCourtGroups.add(clean);
  });

  players.forEach((player) => {
    if (player.status === 'out') return;
    const courtGroupsForPlayer = new Set<string>();
    team.courts.forEach((c) => {
      const cleanPool = (c.poolName || '').trim();
      if (!cleanPool) return;
      if (c.slots.includes(player.id)) {
        courtGroupsForPlayer.add(cleanPool);
      }
    });

    if (courtGroupsForPlayer.size > 0) {
      courtGroupsForPlayer.forEach((g) => groups.add(g));
      return;
    }

    const assigned = (player.practicePool || '').trim();
    if (assigned && (validCourtGroups.size === 0 || validCourtGroups.has(assigned))) {
      groups.add(assigned);
    }
  });

  return Array.from(groups).sort(comparePoolNames);
};

export const formatPracticeMatchplayMessage = (
  team: Team,
  groupBy: 'pool' | 'round' = 'pool',
  customTemplate?: string,
  filterGroups?: string[]
): string => {
  const m = team.matchInfo;
  const title = (m.opponent || '').trim() || 'Club Matchplay';
  const datePart = (m.date || '').trim();
  const locationPart = (m.location || '').trim();
  const times = getPracticeRoundTimes(team);
  const warmupPart = times.warmup.trim();
  const scheduleLine = formatPracticeScheduleLine(team);

  const configuredSlots = getPracticeRoundSlots(times.roundCount);
  const usedSlots = configuredSlots.filter((slot) =>
    team.courts.some((c) => c.timeSlot === slot)
  );
  const activeSlots = usedSlots.length > 0 ? usedSlots : configuredSlots;

  const allPoolNames = getPracticePoolNames(team);
  const filterSet =
    filterGroups && filterGroups.length > 0
      ? new Set(
          filterGroups
            .map((g) => g.trim().replace(/^Pool\s+/i, 'Group ').toLowerCase())
            .filter(Boolean)
        )
      : null;
  const matchesFilter = (poolName?: string) => {
    if (!filterSet) return true;
    const normalized = (poolName || '').trim().replace(/^Pool\s+/i, 'Group ').toLowerCase();
    return normalized.length > 0 && filterSet.has(normalized);
  };

  const formatCourtLines = (c: Court, includeFormatHeading = false): string[] => {
    if (c.isDefaulted) {
      return includeFormatHeading
        ? [`${c.type === 'Singles' ? 'Singles' : 'Doubles'}: Default`]
        : ['Default'];
    }
    const matchup = formatCourtMatchup(team, c, 'Open');
    if (c.type !== 'Singles' && matchup.isHeadToHead) {
      return includeFormatHeading
        ? [`${c.type}:`, matchup.sideAText, `vs ${matchup.sideBText}`]
        : [matchup.sideAText, `vs ${matchup.sideBText}`];
    }
    return includeFormatHeading
      ? [`${c.type === 'Singles' ? 'Singles' : 'Doubles'}: ${matchup.fullText}`]
      : [matchup.fullText];
  };

  const lineupComplete = isMatchplayLineupComplete(team);
  const poolNames = filterSet ? allPoolNames.filter((name) => matchesFilter(name)) : allPoolNames;
  const hasPools =
    lineupComplete &&
    poolNames.length > 0 &&
    team.courts.some((c) => Boolean(c.poolName?.trim()) && matchesFilter(c.poolName));

  let poolsText = '';

  if (!lineupComplete) {
    poolsText = '';
  } else if (groupBy === 'pool' && hasPools) {
    const poolBlocks: string[] = [];
    poolNames.forEach((poolName) => {
      const poolCourts = team.courts.filter((c) => (c.poolName || '').trim() === poolName);
      if (poolCourts.length === 0) return;

      const courtNums = Array.from(
        new Set(poolCourts.map((c) => c.label.split('·')[0]?.trim() || c.label.trim()).filter(Boolean))
      );
      const displayName = poolName.replace(/^Pool\s+/i, 'Group ');
      const heading =
        courtNums.length > 0
          ? `${displayName.toUpperCase()} — ${courtNums.join(' & ')}`
          : displayName.toUpperCase();

      const roundSections: string[] = [];
      activeSlots.forEach((slot) => {
        const slotCourts = poolCourts.filter((c) => c.timeSlot === slot);
        if (slotCourts.length === 0) return;
        const roundStamp = formatPracticeRoundStamp(team, slot, slotCourts[0]);
        const byes = getPracticePoolByes(team, poolName, slot);

        const roundLines: string[] = [roundStamp];
        slotCourts.forEach((c) => {
          roundLines.push(...formatCourtLines(c, slotCourts.length > 1));
        });
        if (byes.length > 0) {
          roundLines.push(`Bye: ${byes.map((b) => b.name).join(', ')}`);
        }
        roundSections.push(roundLines.join('\n'));
      });

      poolBlocks.push([heading, ...roundSections].join('\n\n'));
    });

    // Any ungrouped courts (only shown when not filtering to specific group(s))
    if (!filterSet) {
      const unpooled = team.courts.filter((c) => !c.poolName?.trim());
      if (unpooled.length > 0) {
        const extraSections: string[] = ['OPEN COURTS'];
        PRACTICE_ROUND_SLOTS.forEach((slot) => {
          unpooled
            .filter((c) => c.timeSlot === slot)
            .forEach((c) => {
              const stamp = formatPracticeRoundStamp(team, c.timeSlot, c);
              extraSections.push([`${stamp} · ${c.label}`, ...formatCourtLines(c)].join('\n'));
            });
        });
        poolBlocks.push(extraSections.join('\n\n'));
      }
    }

    poolsText = poolBlocks.join('\n\n──────────\n\n');
  } else {
    // Group by Round (or fallback when groups haven't been built yet)
    const roundBlocks: string[] = [];
    activeSlots.forEach((slot) => {
      const slotCourts = team.courts.filter(
        (c) => c.timeSlot === slot && matchesFilter(c.poolName)
      );
      if (slotCourts.length === 0) return;
      const stamp = formatPracticeRoundStamp(team, slot, slotCourts[0]);
      const courtBlocks: string[] = [stamp];

      slotCourts.forEach((c, idx) => {
        const courtShort = c.label.split('·')[0]?.trim() || `Court ${idx + 1}`;
        const groupLabel = c.poolName?.trim().replace(/^Pool\s+/i, 'Group ');
        const tag = groupLabel ? `${courtShort} (${groupLabel})` : c.label || `Court ${idx + 1}`;
        if (c.isDefaulted) {
          courtBlocks.push(`${tag}: Default`);
        } else {
          const matchup = formatCourtMatchup(team, c, 'Open');
          if (c.type !== 'Singles' && matchup.isHeadToHead) {
            courtBlocks.push(`${tag}\n${matchup.sideAText}\nvs ${matchup.sideBText}`);
          } else {
            courtBlocks.push(`${tag}: ${matchup.fullText}`);
          }
        }
      });

      if (hasPools) {
        const roundByes: string[] = [];
        poolNames.forEach((poolName) => {
          const byes = getPracticePoolByes(team, poolName, slot);
          const groupLabel = poolName.replace(/^Pool\s+/i, 'Group ');
          byes.forEach((b) => roundByes.push(`${b.name} (${groupLabel})`));
        });
        if (roundByes.length > 0) {
          courtBlocks.push(`Byes: ${roundByes.join(', ')}`);
        }
      }

      roundBlocks.push(courtBlocks.join('\n\n'));
    });

    poolsText =
      roundBlocks.length > 0
        ? roundBlocks.join('\n\n──────────\n\n')
        : '';
  }

  const trimmedTpl = (customTemplate || '').trim();
  if (trimmedTpl) {
    const hasExplicitDateTag = trimmedTpl.includes('[Date]');
    const titleToken = !hasExplicitDateTag && datePart ? `${title} · ${datePart}` : title;
    const rawLines = trimmedTpl.split('\n');
    const linesToProcess = lineupComplete
      ? rawLines
      : (() => {
          const bodyIdx = rawLines.findIndex((line) => /\[(?:Groups|Pools)\]/i.test(line));
          return bodyIdx >= 0 ? rawLines.slice(0, bodyIdx) : rawLines;
        })();
    const processedLines = linesToProcess.reduce<string[]>((acc, line) => {
      if (!locationPart && /^\s*Location\s*:\s*\[Location\]\s*$/i.test(line)) {
        return acc;
      }
      if (!datePart && /^\s*Date\s*:\s*\[Date\]\s*$/i.test(line)) {
        return acc;
      }
      if (!warmupPart && /^\s*Warmup\s*:\s*\[Warmup\]\s*$/i.test(line)) {
        return acc;
      }
      if (!times.timeWindow && /^\s*Time\s*:\s*\[Time\]\s*$/i.test(line)) {
        return acc;
      }
      const replaced = line
        .replace(/\[Title\]/g, titleToken)
        .replace(/\[Date\]/g, datePart)
        .replace(/\[Location\]/g, locationPart)
        .replace(/\[Time\]/gi, times.timeWindow)
        .replace(/\[Warmup\]/g, warmupPart)
        .replace(/\[Schedule\]/g, scheduleLine)
        .replace(/\[(?:Groups|Pools)\]/gi, poolsText);
      acc.push(replaced);
      return acc;
    }, []);
    return processedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  const headerLines: string[] = [
    datePart ? `${title} · ${datePart}` : title
  ];
  if (locationPart) {
    headerLines.push(`Location: ${locationPart}`);
  }
  if (times.timeWindow) {
    headerLines.push(`Time: ${times.timeWindow}`);
  }
  if (warmupPart) {
    headerLines.push(`Warmup: ${warmupPart}`);
  }

  return poolsText ? `${headerLines.join('\n')}\n\n${poolsText}`.trim() : headerLines.join('\n').trim();
};
