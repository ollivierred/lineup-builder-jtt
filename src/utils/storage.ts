import {
  DEFAULT_AVAILABILITY_TEMPLATE,
  DEFAULT_FOLLOWUP_TEMPLATE,
  DEFAULT_LINEUP_TEMPLATE,
  DEFAULT_SYNC_CODE,
  SCORECARD_DRAFTS_KEY
} from '../constants';
import type {
  AppState,
  Court,
  CourtType,
  DeletedMatchEntry,
  HomeAway,
  MatchHistoryEntry,
  MatchHistoryPlayerEntry,
  Player,
  PlayerStatus,
  Team,
  TimeSlot
} from '../types';

export const TRASH_RETENTION_DAYS = 30;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const MAX_DELETED_HISTORY = 50;

export const pruneDeletedHistory = (
  entries: DeletedMatchEntry[],
  now = Date.now()
): DeletedMatchEntry[] => {
  const seen = new Set<string>();
  const kept: DeletedMatchEntry[] = [];
  for (const item of entries) {
    if (!item || !item.id || seen.has(item.id)) continue;
    const ts = Date.parse(item.deletedAt);
    if (!Number.isFinite(ts) || now - ts > TRASH_RETENTION_MS) continue;
    seen.add(item.id);
    kept.push(item);
    if (kept.length >= MAX_DELETED_HISTORY) break;
  }
  return kept;
};

export const getDeletedMatchDaysLeft = (deletedAt: string, now = Date.now()): number => {
  const ts = Date.parse(deletedAt);
  if (!Number.isFinite(ts)) return 0;
  const remainingMs = TRASH_RETENTION_MS - (now - ts);
  if (remainingMs <= 0) return 0;
  return Math.min(TRASH_RETENTION_DAYS, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
};

export const uid = (prefix = 'id'): string => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;

export const sanitizeFirestoreId = (raw: unknown, prefix = 'id'): string => {
  if (typeof raw !== 'string') return uid(prefix);
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 128);
  return cleaned || uid(prefix);
};

export const readStorage = <T,>(key: string, fallback: T, parseJson = false): T => {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return fallback;
    return parseJson ? ((JSON.parse(raw) as T) ?? fallback) : (raw as unknown as T);
  } catch {
    return fallback;
  }
};

export const writeStorage = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / private browsing errors
  }
};

export interface CourtScoreDraft {
  oppNames: string[];
  ourScore: string;
  oppScore: string;
  ourTb: string;
  oppTb: string;
  showTb: boolean;
  updatedAt: number;
}

type ScoreDraftMap = Record<string, CourtScoreDraft>;

const draftKey = (teamId: string, courtId: string): string => `${teamId}::${courtId}`;

export const readScoreDrafts = (): ScoreDraftMap => {
  const raw = readStorage<ScoreDraftMap | null>(SCORECARD_DRAFTS_KEY, null, true);
  return raw && typeof raw === 'object' ? raw : {};
};

export const saveCourtScoreDraft = (teamId: string, court: Court): void => {
  const drafts = readScoreDrafts();
  drafts[draftKey(teamId, court.id)] = {
    oppNames: court.slots.map((_, i) => (court.oppNames || [])[i] || ''),
    ourScore: court.ourScore || '',
    oppScore: court.oppScore || '',
    ourTb: court.ourTb || '',
    oppTb: court.oppTb || '',
    showTb: Boolean(court.showTb || court.ourTb || court.oppTb),
    updatedAt: Date.now()
  };
  writeStorage(SCORECARD_DRAFTS_KEY, JSON.stringify(drafts));
};

export const clearTeamScoreDrafts = (teamIds: Iterable<string>): void => {
  const idSet = new Set(teamIds);
  if (idSet.size === 0) return;
  const drafts = readScoreDrafts();
  let changed = false;
  Object.keys(drafts).forEach((key) => {
    const teamId = key.split('::')[0];
    if (idSet.has(teamId)) {
      delete drafts[key];
      changed = true;
    }
  });
  if (changed) {
    writeStorage(SCORECARD_DRAFTS_KEY, JSON.stringify(drafts));
  }
};

export const clearAllScoreDrafts = (): void => {
  try {
    localStorage.removeItem(SCORECARD_DRAFTS_KEY);
  } catch {
    // Ignore storage errors
  }
};

export const applyCourtScoreDrafts = (state: AppState): AppState => {
  const drafts = readScoreDrafts();
  const keys = Object.keys(drafts);
  if (keys.length === 0) return state;

  return {
    ...state,
    teams: state.teams.map((team) => ({
      ...team,
      courts: team.courts.map((court) => {
        const draft = drafts[draftKey(team.id, court.id)];
        if (!draft) return court;
        return {
          ...court,
          oppNames: court.slots.map((_, i) => (Array.isArray(draft.oppNames) ? draft.oppNames[i] || '' : '')),
          ourScore: typeof draft.ourScore === 'string' ? draft.ourScore : court.ourScore,
          oppScore: typeof draft.oppScore === 'string' ? draft.oppScore : court.oppScore,
          ourTb: typeof draft.ourTb === 'string' ? draft.ourTb : court.ourTb,
          oppTb: typeof draft.oppTb === 'string' ? draft.oppTb : court.oppTb,
          showTb: Boolean(draft.showTb || draft.ourTb || draft.oppTb)
        };
      })
    }))
  };
};

export const createCourt = (type: CourtType = 'Doubles', num = 1): Court => {
  const isSingles = type === 'Singles';
  return {
    id: uid('crt'),
    type,
    label: `${type} #${num}`,
    timeSlot: isSingles ? '2nd Hr' : '1st Hr',
    slots: isSingles ? [''] : ['', ''],
    oppNames: isSingles ? [''] : ['', ''],
    ourScore: '',
    oppScore: '',
    ourTb: '',
    oppTb: '',
    showTb: false
  };
};

export const createDefaultCourts = (): Court[] => [
  createCourt('Doubles', 1),
  createCourt('Doubles', 2),
  createCourt('Singles', 1),
  createCourt('Singles', 2)
];

export const createSeedTeams = (): Team[] => {
  const t1Players: Player[] = [
    { id: 'p_gab', name: 'Gabrielle Fenemore', gender: 'F', status: 'in', available: true },
    { id: 'p_mil', name: 'Miles Beckmann', gender: 'M', status: 'in', available: true },
    { id: 'p_mit', name: 'Mitchell James', gender: 'M', status: 'in', available: true },
    { id: 'p_isa', name: 'Isaac Cornell', gender: 'M', status: 'in', available: true },
    { id: 'p_sam', name: 'Sam Wilkinson', gender: 'M', status: 'in', available: true },
    { id: 'p_emm', name: 'Emmett Munsey', gender: 'M', status: 'in', available: true },
    { id: 'p_cla', name: 'Clara Vance', gender: 'F', status: 'pending', available: false },
    { id: 'p_leo', name: 'Leo Takahashi', gender: 'M', status: 'out', available: false }
  ];
  const t1Courts: Court[] = [
    { id: 'c_d1', type: 'Doubles', label: 'Doubles #1', timeSlot: '1st Hr', slots: ['p_gab', 'p_mil'], oppNames: ['', ''], ourScore: '8', oppScore: '4', ourTb: '', oppTb: '', showTb: false },
    { id: 'c_d2', type: 'Doubles', label: 'Doubles #2', timeSlot: '1st Hr', slots: ['p_mit', 'p_isa'], oppNames: ['', ''], ourScore: '8', oppScore: '3', ourTb: '', oppTb: '', showTb: false },
    { id: 'c_s1', type: 'Singles', label: 'Singles #1', timeSlot: '2nd Hr', slots: ['p_sam'], oppNames: [''], ourScore: '8', oppScore: '2', ourTb: '', oppTb: '', showTb: false },
    { id: 'c_s2', type: 'Singles', label: 'Singles #2', timeSlot: '2nd Hr', slots: ['p_emm'], oppNames: [''], ourScore: '8', oppScore: '3', ourTb: '', oppTb: '', showTb: false }
  ];
  const t2Players: Player[] = [
    { id: 'p2_ava', name: 'Ava Lin', gender: 'F', status: 'in', available: true },
    { id: 'p2_noa', name: 'Noah Patel', gender: 'M', status: 'in', available: true },
    { id: 'p2_mia', name: 'Mia Brooks', gender: 'F', status: 'pending', available: false },
    { id: 'p2_eli', name: 'Eli Gomez', gender: 'M', status: 'pending', available: false },
    { id: 'p2_zoe', name: 'Zoe Mercer', gender: 'F', status: 'in', available: true },
    { id: 'p2_ben', name: 'Ben Carter', gender: 'M', status: 'out', available: false }
  ];
  return [
    {
      id: 'team_14s_dirt',
      name: "14's - Dirt Ballers",
      matchInfo: {
        date: 'Sun, Nov 22',
        opponent: 'Round Hill',
        location: 'KCRC Merriam',
        homeAway: 'Home',
        checkInTime: '3:45 PM',
        doublesTime: '4:00 PM',
        singlesTime: '5:00 PM',
        locked: false,
        lineupLocked: false
      },
      players: t1Players,
      courts: t1Courts,
      history: [
        {
          id: 'm_seed_1',
          date: 'Sun, Nov 15',
          opponent: 'Blue Valley',
          homeAway: 'Away',
          result: 'W',
          scoreSummary: '26-18',
          entries: [
            { playerId: 'p_gab', format: 'Doubles' },
            { playerId: 'p_mil', format: 'Doubles' },
            { playerId: 'p_sam', format: 'Singles' },
            { playerId: 'p_emm', format: 'Singles' }
          ]
        }
      ]
    },
    {
      id: 'team_12s_ace',
      name: "12's - Ace Squad",
      matchInfo: {
        date: 'Sat, Nov 28',
        opponent: 'Genesis South',
        location: 'Overland Park Racquet',
        homeAway: 'Away',
        checkInTime: '1:45 PM',
        doublesTime: '2:00 PM',
        singlesTime: '3:00 PM',
        locked: false,
        lineupLocked: false
      },
      players: t2Players,
      courts: createDefaultCourts(),
      history: []
    }
  ];
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const normalizeState = (raw: any): AppState => {
  const state = raw && typeof raw === 'object' ? { ...raw } : {};
  const rawTeams = Array.isArray(state.teams) && state.teams.length > 0 ? state.teams : createSeedTeams();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const teams: Team[] = rawTeams.map((t: any) => {
    const homeAway: HomeAway = t.matchInfo?.homeAway === 'Away' ? 'Away' : 'Home';
    const matchInfo = {
      date: '',
      opponent: '',
      location: '',
      checkInTime: '',
      doublesTime: '',
      singlesTime: '',
      ...(t.matchInfo || {}),
      homeAway,
      locked: Boolean(t.matchInfo?.locked),
      lineupLocked: Boolean(t.matchInfo?.lineupLocked)
    };

    const players: Player[] = Array.isArray(t.players)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ? t.players.map((p: any) => {
          const hasExplicitStatus = p.status === 'in' || p.status === 'out' || p.status === 'pending';
          const status: PlayerStatus = hasExplicitStatus
            ? p.status
            : p.available === true
              ? 'in'
              : 'out';
          const parentPhone =
            typeof p.parentPhone === 'string' ? p.parentPhone.trim().slice(0, 32) : '';
          return {
            id: p.id || uid('p'),
            name: p.name || 'Player',
            gender: p.gender || '',
            ...(parentPhone ? { parentPhone } : {}),
            status,
            available: status === 'in'
          };
        })
      : [];

    const typeCounts: Record<CourtType, number> = { Doubles: 0, Singles: 0, Mixed: 0 };
    const courts: Court[] = Array.isArray(t.courts) && t.courts.length > 0
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ? t.courts.map((c: any) => {
          const type: CourtType = c.type === 'Singles' || c.type === 'Mixed' ? c.type : 'Doubles';
          typeCounts[type] += 1;
          const courtNum =
            typeof c.number === 'number' && Number.isFinite(c.number) && c.number > 0
              ? c.number
              : typeCounts[type];
          const timeSlot: TimeSlot = c.timeSlot === '1st Hr' || c.timeSlot === '2nd Hr'
            ? c.timeSlot
            : type === 'Singles'
              ? '2nd Hr'
              : '1st Hr';
          const ourScore = c.ourScore != null ? String(c.ourScore) : '';
          const oppScore = c.oppScore != null ? String(c.oppScore) : '';
          const ourTb = c.ourTb != null ? String(c.ourTb) : '';
          const oppTb = c.oppTb != null ? String(c.oppTb) : '';
          return {
            id: c.id || uid('crt'),
            type,
            label: typeof c.label === 'string' && c.label.trim() ? c.label.trim() : `${type} #${courtNum}`,
            timeSlot,
            slots: Array.isArray(c.slots)
              ? c.slots.map((s: unknown) => (typeof s === 'string' ? s : ''))
              : (type === 'Singles' ? [''] : ['', '']),
            oppNames: Array.isArray(c.oppNames)
              ? c.oppNames.map((n: unknown) => (typeof n === 'string' ? n : ''))
              : (type === 'Singles' ? [''] : ['', '']),
            ourScore,
            oppScore,
            ourTb,
            oppTb,
            showTb: Boolean(c.showTb || ourTb || oppTb)
          };
        })
      : createDefaultCourts();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const normalizeMatchEntry = (m: any): MatchHistoryEntry => {
      const entryResult: '' | 'W' | 'L' | 'T' =
        m?.result === 'W' || m?.result === 'L' || m?.result === 'T' ? m.result : '';
      const entries: MatchHistoryPlayerEntry[] = Array.isArray(m?.entries)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ? m.entries.map((e: any) => ({
            playerId: typeof e?.playerId === 'string' ? e.playerId : '',
            format: typeof e?.format === 'string' && e.format ? e.format : 'Doubles',
            ...(typeof e?.court === 'string' && e.court ? { court: e.court } : {})
          }))
        : [];
      return {
        id: typeof m?.id === 'string' && m.id ? m.id : uid('match'),
        date: typeof m?.date === 'string' ? m.date : '',
        opponent: typeof m?.opponent === 'string' ? m.opponent : '',
        homeAway: m?.homeAway === 'Away' ? 'Away' : 'Home',
        result: entryResult,
        scoreSummary: typeof m?.scoreSummary === 'string' ? m.scoreSummary : '',
        entries,
        ...(Array.isArray(m?.availablePlayerIds)
          ? {
              availablePlayerIds: m.availablePlayerIds.filter(
                (id: unknown): id is string => typeof id === 'string'
              )
            }
          : {})
      };
    };

    const history: MatchHistoryEntry[] = Array.isArray(t.history)
      ? t.history.map(normalizeMatchEntry)
      : [];

    const deletedHistory: DeletedMatchEntry[] = pruneDeletedHistory(
      Array.isArray(t.deletedHistory)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ? t.deletedHistory.map((m: any) => ({
            ...normalizeMatchEntry(m),
            deletedAt:
              typeof m?.deletedAt === 'string' && Number.isFinite(Date.parse(m.deletedAt))
                ? m.deletedAt
                : new Date().toISOString()
          }))
        : []
    );

    return {
      id: sanitizeFirestoreId(t.id, 'team'),
      name: t.name || 'My JTT Team',
      matchInfo,
      players,
      courts,
      history,
      deletedHistory
    };
  });

  const normalizedActiveRaw =
    typeof state.activeTeamId === 'string' && state.activeTeamId.trim()
      ? sanitizeFirestoreId(state.activeTeamId, 'team')
      : '';
  const activeTeamId = teams.some((t) => t.id === normalizedActiveRaw) ? normalizedActiveRaw : teams[0].id;
  // Support legacy backups where custom templates were stored inside each team object
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const activeRawTeam = rawTeams.find((t: any) => t && t.id === activeTeamId);
  const legacyTeamTemplates =
    activeRawTeam?.templates && typeof activeRawTeam.templates === 'object'
      ? activeRawTeam.templates
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      : rawTeams.find((t: any) => t?.templates && typeof t.templates === 'object')?.templates;
  const rawTemplates =
    state.templates && typeof state.templates === 'object' && Object.keys(state.templates).length > 0
      ? state.templates
      : legacyTeamTemplates || {};

  const templates = {
    availability:
      typeof rawTemplates.availability === 'string' && rawTemplates.availability
        ? rawTemplates.availability
        : DEFAULT_AVAILABILITY_TEMPLATE,
    followup:
      typeof rawTemplates.followup === 'string' && rawTemplates.followup
        ? rawTemplates.followup
        : DEFAULT_FOLLOWUP_TEMPLATE,
    lineup:
      typeof rawTemplates.lineup === 'string' && rawTemplates.lineup
        ? rawTemplates.lineup
        : DEFAULT_LINEUP_TEMPLATE
  };
  const syncCode = typeof state.syncCode === 'string' && state.syncCode.trim()
    ? state.syncCode.trim()
    : DEFAULT_SYNC_CODE;

  return { teams, activeTeamId, templates, syncCode };
};
