import type { Court, CourtType, MatchHistoryEntry, Player, PlayerStats, SeasonRecord, Team, TimeSlot } from '../types';
import { formatStandardPhone, uid } from './storage';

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
  const standardMinPlayers = Math.max(wave1Slots, wave2Slots);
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

export interface AutoFillResult {
  courts: Court[];
  distinctPlayersScheduled: number;
  filledSlots: number;
  totalSlots: number;
  inCount: number;
  rebuiltFullLineup: boolean;
  autoSplitHours: boolean;
}

/**
 * Optimal JTT Lineup Auto-Fill:
 * 1. If 3 players are IN and courts are stacked (e.g. 2D in 1st Hr + 2S in 2nd Hr), auto-splits into 1D+1S per hour.
 * 2. Maximizes distinct IN players scheduled (e.g., if 6 are IN for 6 spots, all 6 play once).
 * 3. When choosing subs (IN > spots) or double-duty (IN < spots), prioritizes players with fewest total matches played.
 * 4. Globally assigns players to Singles vs Doubles (and Mixed) to balance each player's historical format counts.
 * 5. Never double-books a player in the same time wave (1st Hr / 2nd Hr), and ensures different Singles & Doubles
 *    assignments between 1st Hr and 2nd Hr when players play both hours (e.g. 3-player Split Hr).
 */
export const buildAutoFilledCourts = (team: Team): AutoFillResult => {
  const stats = computePlayerStats(team);
  const inPlayers = team.players.filter((p) => p.status === 'in');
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
    '2nd Hr': new Set<string>()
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

  // If every slot is already filled with valid IN players, rebuild from scratch so Auto-Fill re-optimizes cleanly.
  const rebuiltFullLineup = validFilledCount === totalSlots;
  if (rebuiltFullLineup) {
    waveUsed['1st Hr'].clear();
    waveUsed['2nd Hr'].clear();
    nextCourts.forEach((court) => {
      court.slots = court.slots.map(() => '');
    });
  }

  // Auto-split into 1D + 1S per hour when only 3 players are IN and one hour currently requires 4+ players.
  let autoSplitHours = false;
  if (inPlayers.length === 3 && (validFilledCount === 0 || rebuiltFullLineup)) {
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
  const playerWaveNode = (i: number, waveIdx: number) => 1 + N + i * 2 + waveIdx;
  const slotNode = (k: number) => 1 + 3 * N + k;
  const SNK = 1 + 3 * N + K;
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
  const TOTAL_PLAYED_WEIGHT = 50_000;
  const TIMES_OUT_WEIGHT = 500;

  // Connect SRC -> Player with tiered match capacities (ensuring all distinct players play before any double-duty).
  inPlayers.forEach((player, i) => {
    const pStats = stats[player.id];
    const alreadyCount = preAssignedTotal[player.id] || 0;
    const baseParticipationCost =
      (pStats?.totalPlayed || 0) * TOTAL_PLAYED_WEIGHT +
      (maxTimesOut - (pStats?.timesOut || 0)) * TIMES_OUT_WEIGHT +
      i;

    const availableWaves =
      (waveUsed['1st Hr'].has(player.id) ? 0 : 1) + (waveUsed['2nd Hr'].has(player.id) ? 0 : 1);

    for (let matchNum = 0; matchNum < availableWaves; matchNum++) {
      const nthMatchToday = alreadyCount + matchNum; // 0 = 1st match today, 1 = 2nd match today
      const tierPenalty = nthMatchToday * DOUBLE_DUTY_PENALTY;
      addEdge(SRC, playerNode(i), 1, tierPenalty + baseParticipationCost);
    }

    if (!waveUsed['1st Hr'].has(player.id)) {
      addEdge(playerNode(i), playerWaveNode(i, 0), 1, 0);
    }
    if (!waveUsed['2nd Hr'].has(player.id)) {
      addEdge(playerNode(i), playerWaveNode(i, 1), 1, 0);
    }
  });

  // Connect PlayerWave -> OpenSlot weighted by format balance cost.
  const assignmentEdges: { playerIdx: number; slotIdxInOpen: number; edge: FlowEdge }[] = [];

  openSlots.forEach((slot, k) => {
    const waveIdx = slot.wave === '1st Hr' ? 0 : 1;
    inPlayers.forEach((player, i) => {
      if (waveUsed[slot.wave].has(player.id)) return;
      if (player.availabilityWindow === '1st Hr' && slot.wave !== '1st Hr') return;
      if (player.availabilityWindow === '2nd Hr' && slot.wave !== '2nd Hr') return;
      const pStats = stats[player.id];
      const preFormatToday = preAssignedByFormat[player.id]?.[slot.format] || 0;
      const priorFormat = getFormatHistoryCount(pStats, slot.format) + preFormatToday;
      const priorTotal = (pStats?.totalPlayed || 0) + (preAssignedTotal[player.id] || 0);
      const repeatSinglesPenalty =
        slot.format === 'Singles' && preFormatToday > 0 ? REPEAT_SINGLES_TODAY_PENALTY : 0;
      const formatCost = getFormatStepCost(priorFormat, priorTotal) + repeatSinglesPenalty;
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

    nextCourts.forEach((court) => {
      if (court.type !== 'Singles' && court.slots.length === 2 && court.slots[0] && court.slots[1]) {
        const pairKey = [court.slots[0], court.slots[1]].sort().join('|');
        const seen = doublesPairCounts.get(pairKey) || 0;
        if (seen > 0) cost += REPEAT_DOUBLES_PAIR_PENALTY;
        doublesPairCounts.set(pairKey, seen + 1);
      }

      court.slots.forEach((pid) => {
        if (!pid) return;
        if (!perPlayerFormats[pid]) perPlayerFormats[pid] = [];
        perPlayerFormats[pid].push(court.type);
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
        cost += getFormatStepCost(counts[fmt], total);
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
        if (sA.courtIdx === sB.courtIdx) continue;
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

export const buildMatchHistoryEntry = (team: Team): MatchHistoryEntry => {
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
  return {
    id: uid('match'),
    date: team.matchInfo.date || 'Match Day',
    opponent: team.matchInfo.opponent || 'Opponent',
    homeAway: team.matchInfo.homeAway || 'Home',
    result,
    scoreSummary: hasAnyScore ? `${ourGames}-${oppGames}` : '',
    entries,
    ...(availablePlayerIds.length > 0 ? { availablePlayerIds } : {})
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
          : c.slots.map((pid) => getPlayerName(team, pid) || 'Open').join(' / ');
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

export const applyTemplateTags = (tpl: string, team: Team, rsvpUrl?: string): string => {
  const m = team.matchInfo;
  const pendingPlayers = team.players.filter((p) => p.status === 'pending');
  const pending = pendingPlayers.map((p) => p.name).join('\n') || 'None';
  const subPlayers = getUnassignedAvailablePlayers(team);
  const subs = subPlayers.map((p) => p.name).join('\n') || 'None';
  const cleanRsvpUrl = (rsvpUrl || '').trim();

  let text = String(tpl || '').replace(/\r\n/g, '\n');

  // If there are no subs, cleanly omit the default "Matchplay / Subs" block so there's no empty section
  if (subPlayers.length === 0) {
    text = text.replace(/\n{0,2}Matchplay \/ Subs:?\s*\n(?:\[Subs\]|\{Subs\})(?=\n|$)/i, '');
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

  return text
    .replace(/\[Team\]|\{Team\}/g, team.name || 'My JTT Team')
    .replace(/\[Date\]|\{Date\}/g, m.date || 'TBD')
    .replace(/\[Opponent\]|\{Opponent\}/g, m.opponent || 'Opponent')
    .replace(/\[Location\]|\{Location\}/g, m.location || 'TBD')
    .replace(/\[Home\/Away\]|\{HomeAway\}/g, m.homeAway || 'Home')
    .replace(/\[Check-In\]|\{CheckInTime\}/g, m.checkInTime || 'TBD')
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
  const header = `JTT Lineup for ${datePart}`;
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
