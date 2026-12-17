import type {
  Court,
  CourtType,
  PlayerStats,
  Team,
  TimeSlot
} from "../types";
import { createCourt } from "./storage";
import { computePlayerStats, getPlayerName, isTeamInPracticeMode } from "./teamMetrics";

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
