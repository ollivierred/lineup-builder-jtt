import {
  DEFAULT_AVAILABILITY_TEMPLATE,
  DEFAULT_FOLLOWUP_TEMPLATE,
  DEFAULT_LINEUP_TEMPLATE,
  DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE,
  DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE,
  DEFAULT_MATCHPLAY_PRESET,
  DEFAULT_MATCHPLAY_TEMPLATE,
  DEFAULT_SYNC_CODE,
  LEGACY_DEFAULT_AVAILABILITY_TEMPLATES,
  LEGACY_DEFAULT_FOLLOWUP_TEMPLATES,
  LEGACY_DEFAULT_LINEUP_TEMPLATES,
  LEGACY_DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATES,
  LEGACY_DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATES,
  LEGACY_DEFAULT_MATCHPLAY_TEMPLATES,
  SCORECARD_DRAFTS_KEY
} from '../constants';
import type {
  AppState,
  ArchivedPlayerSummary,
  ArchivedSeason,
  ClubRosterMember,
  CoachContact,
  Court,
  CourtType,
  DeletedMatchEntry,
  HomeAway,
  MatchHistoryEntry,
  MatchHistoryPlayerEntry,
  MatchplayMessageGroupBy,
  MatchplayPoolStyle,
  MatchplayPreset,
  Player,
  PlayerStatus,
  ScheduledMatch,
  SeasonStatus,
  Team,
  TimeSlot
} from '../types';

export const TRASH_RETENTION_DAYS = 30;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const MAX_DELETED_HISTORY = 50;
export const MAX_SCHEDULE = 50;
export const MAX_ARCHIVED_SEASONS = 20;
export const MAX_WORKSPACE_ARCHIVED_SEASONS = 60;
export const MAX_CLUB_ROSTER = 150;
export const CLUB_PRACTICE_TEAM_ID = 'club_practice';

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

export const formatStandardPhone = (raw: string): string => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const withoutPlusOne = trimmed.replace(/^\+1[\s.-]*/, '').trim();
  const digits = withoutPlusOne.replace(/\D/g, '');
  if (!digits) return '';
  const normalizedDigits = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (normalizedDigits.length === 10) {
    return `(${normalizedDigits.slice(0, 3)}) ${normalizedDigits.slice(3, 6)}-${normalizedDigits.slice(6)}`;
  }
  return withoutPlusOne.slice(0, 32);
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

  const applyToTeam = (team: Team): Team => ({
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
  });

  return {
    ...state,
    teams: state.teams.map(applyToTeam),
    ...(state.practiceSession ? { practiceSession: applyToTeam(state.practiceSession) } : {})
  };
};

export const createCourt = (
  type: CourtType = 'Doubles',
  num = 1,
  headToHead = false
): Court => {
  const isSingles = type === 'Singles';
  const sideSize = isSingles ? 1 : 2;
  const totalSlots = headToHead ? sideSize * 2 : sideSize;
  return {
    id: uid('crt'),
    type,
    label: `${type} #${num}`,
    timeSlot: isSingles ? '2nd Hr' : '1st Hr',
    slots: Array.from({ length: totalSlots }, () => ''),
    oppNames: Array.from({ length: sideSize }, () => ''),
    ourScore: '',
    oppScore: '',
    ourTb: '',
    oppTb: '',
    showTb: false
  };
};

export const createDefaultCourts = (headToHead = false): Court[] => [
  createCourt('Doubles', 1, headToHead),
  createCourt('Doubles', 2, headToHead),
  createCourt('Singles', 1, headToHead),
  createCourt('Singles', 2, headToHead)
];

export const createSeedTeams = (): Team[] => {
  const t1Players: Player[] = [
    { id: 'p_sam1', name: 'Jordan Ellis', gender: 'F', status: 'in', available: true },
    { id: 'p_sam2', name: 'Owen Brooks', gender: 'M', status: 'in', available: true },
    { id: 'p_sam3', name: 'Maya Chen', gender: 'F', status: 'in', available: true },
    { id: 'p_sam4', name: 'Lucas Hayes', gender: 'M', status: 'in', available: true },
    { id: 'p_sam5', name: 'Harper Reid', gender: 'F', status: 'in', available: true },
    { id: 'p_sam6', name: 'Caleb Foster', gender: 'M', status: 'in', available: true },
    { id: 'p_cla', name: 'Clara Vance', gender: 'F', status: 'pending', available: false },
    { id: 'p_leo', name: 'Leo Takahashi', gender: 'M', status: 'out', available: false }
  ];
  const t1Courts: Court[] = [
    { id: 'c_d1', type: 'Doubles', label: 'Doubles #1', timeSlot: '1st Hr', slots: ['p_sam1', 'p_sam2'], oppNames: ['', ''], ourScore: '8', oppScore: '4', ourTb: '', oppTb: '', showTb: false },
    { id: 'c_d2', type: 'Doubles', label: 'Doubles #2', timeSlot: '1st Hr', slots: ['p_sam3', 'p_sam4'], oppNames: ['', ''], ourScore: '8', oppScore: '3', ourTb: '', oppTb: '', showTb: false },
    { id: 'c_s1', type: 'Singles', label: 'Singles #1', timeSlot: '2nd Hr', slots: ['p_sam5'], oppNames: [''], ourScore: '8', oppScore: '2', ourTb: '', oppTb: '', showTb: false },
    { id: 'c_s2', type: 'Singles', label: 'Singles #2', timeSlot: '2nd Hr', slots: ['p_sam6'], oppNames: [''], ourScore: '8', oppScore: '3', ourTb: '', oppTb: '', showTb: false }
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
      id: 'team_14s_demo',
      name: "14's - Baseline Club",
      matchInfo: {
        date: 'Sun, Nov 22',
        opponent: 'Oakridge Tennis',
        location: 'Metro Park Courts',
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
          opponent: 'Lakeside Club',
          homeAway: 'Away',
          result: 'W',
          scoreSummary: '26-18',
          entries: [
            { playerId: 'p_sam1', format: 'Doubles' },
            { playerId: 'p_sam2', format: 'Doubles' },
            { playerId: 'p_sam5', format: 'Singles' },
            { playerId: 'p_sam6', format: 'Singles' }
          ]
        }
      ]
    },
    {
      id: 'team_12s_ace',
      name: "12's - Ace Squad",
      matchInfo: {
        date: 'Sat, Nov 28',
        opponent: 'Summit South',
        location: 'Westside Racquet',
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

const asRecord = (val: unknown): Record<string, unknown> =>
  val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : {};

const asString = (val: unknown, fallback = ''): string =>
  typeof val === 'string' ? val : fallback;

const toNonNegInt = (val: unknown): number =>
  typeof val === 'number' && Number.isFinite(val) && val > 0 ? Math.round(val) : 0;

const normalizeMatchEntry = (rawMatch: unknown): MatchHistoryEntry => {
  const m = asRecord(rawMatch);
  const rawResult = m.result;
  const result = rawResult === 'W' || rawResult === 'L' || rawResult === 'T' ? rawResult : '';
  const loggedByUid = typeof m.loggedByUid === 'string' && m.loggedByUid.trim()
    ? m.loggedByUid.trim().slice(0, 128)
    : undefined;
  const loggedByName = typeof m.loggedByName === 'string' && m.loggedByName.trim()
    ? m.loggedByName.trim().slice(0, 80)
    : undefined;
  const loggedAtMs =
    typeof m.loggedAtMs === 'number' && Number.isFinite(m.loggedAtMs) && m.loggedAtMs > 0
      ? Math.round(m.loggedAtMs)
      : undefined;
  return {
    id: asString(m.id) || uid('match'),
    date: asString(m.date),
    opponent: asString(m.opponent),
    homeAway: m.homeAway === 'Away' ? 'Away' : 'Home',
    result,
    scoreSummary: asString(m.scoreSummary),
    entries: Array.isArray(m.entries)
      ? m.entries
          .map((rawEntry): MatchHistoryPlayerEntry | null => {
            if (!rawEntry || typeof rawEntry !== 'object') return null;
            const e = asRecord(rawEntry);
            return {
              playerId: asString(e.playerId),
              format: asString(e.format) || 'Doubles',
              ...(typeof e.court === 'string' && e.court ? { court: e.court } : {}),
              ...(typeof e.ourScore === 'string' && e.ourScore ? { ourScore: e.ourScore } : {}),
              ...(typeof e.oppScore === 'string' && e.oppScore ? { oppScore: e.oppScore } : {})
            };
          })
          .filter((entry): entry is MatchHistoryPlayerEntry => Boolean(entry))
      : [],
    ...(Array.isArray(m.availablePlayerIds)
      ? {
          availablePlayerIds: m.availablePlayerIds.filter(
            (id): id is string => typeof id === 'string'
          )
        }
      : {}),
    ...(loggedByUid ? { loggedByUid } : {}),
    ...(loggedByName ? { loggedByName } : {}),
    ...(loggedAtMs ? { loggedAtMs } : {})
  };
};

const normalizeArchivedSeasonsList = (rawList: unknown, maxLen: number): ArchivedSeason[] =>
  Array.isArray(rawList)
    ? rawList
        .map((rawSeason): ArchivedSeason | null => {
          if (!rawSeason || typeof rawSeason !== 'object') return null;
          const s = asRecord(rawSeason);
          const label = asString(s.label).trim().slice(0, 80) || 'Past Season';
          const teamId =
            typeof s.teamId === 'string' && s.teamId.trim()
              ? sanitizeFirestoreId(s.teamId, 'team')
              : undefined;
          const teamName =
            typeof s.teamName === 'string' && s.teamName.trim()
              ? s.teamName.trim().slice(0, 120)
              : undefined;
          const archivedAt =
            typeof s.archivedAt === 'string' && Number.isFinite(Date.parse(s.archivedAt))
              ? s.archivedAt
              : new Date().toISOString();
          const matches = Array.isArray(s.matches)
            ? s.matches.slice(0, 200).map(normalizeMatchEntry)
            : [];
          const rawRec = asRecord(s.record);
          const record = {
            wins: toNonNegInt(rawRec.wins),
            losses: toNonNegInt(rawRec.losses),
            ties: toNonNegInt(rawRec.ties),
            total: toNonNegInt(rawRec.total) || matches.length
          };
          const playerSummaries: ArchivedPlayerSummary[] = Array.isArray(s.playerSummaries)
            ? s.playerSummaries
                .map((rawPs): ArchivedPlayerSummary | null => {
                  if (!rawPs || typeof rawPs !== 'object') return null;
                  const ps = asRecord(rawPs);
                  const name = asString(ps.name).trim().slice(0, 100);
                  if (!name) return null;
                  return {
                    playerId: sanitizeFirestoreId(ps.playerId, 'p'),
                    name,
                    totalPlayed: toNonNegInt(ps.totalPlayed),
                    doubles: toNonNegInt(ps.doubles),
                    singles: toNonNegInt(ps.singles),
                    mixed: toNonNegInt(ps.mixed),
                    timesOut: toNonNegInt(ps.timesOut),
                    gamesWon: toNonNegInt(ps.gamesWon)
                  };
                })
                .filter((item): item is ArchivedPlayerSummary => Boolean(item))
                .slice(0, 100)
            : [];
          return {
            id: sanitizeFirestoreId(s.id, 'season'),
            ...(teamId ? { teamId } : {}),
            ...(teamName ? { teamName } : {}),
            label,
            archivedAt,
            record,
            matches,
            playerSummaries
          };
        })
        .filter((item): item is ArchivedSeason => Boolean(item))
        .slice(0, maxLen)
    : [];

export const normalizeState = (raw: unknown): AppState => {
  const state = asRecord(raw);
  const rawTeamsInput: unknown[] = Array.isArray(state.teams) ? state.teams : [];
  const extractedPracticeFromTeams = rawTeamsInput.find(
    (item) => sanitizeFirestoreId(asRecord(item).id, 'team') === CLUB_PRACTICE_TEAM_ID
  );
  const filteredRawTeams = rawTeamsInput.filter(
    (item) => sanitizeFirestoreId(asRecord(item).id, 'team') !== CLUB_PRACTICE_TEAM_ID
  );
  const workspaceArchivedSeasons = normalizeArchivedSeasonsList(
    state.archivedSeasons,
    MAX_WORKSPACE_ARCHIVED_SEASONS
  );
  const rawPracticeCandidate =
    state.practiceSession && typeof state.practiceSession === 'object'
      ? state.practiceSession
      : extractedPracticeFromTeams;
  const hasExplicitEmptyTeams =
    Array.isArray(state.teams) &&
    filteredRawTeams.length === 0 &&
    (workspaceArchivedSeasons.length > 0 ||
      Boolean(rawPracticeCandidate) ||
      state.activeTeamId === '' ||
      (typeof state.syncCode === 'string' && state.syncCode.trim().length > 0));
  const rawTeams: unknown[] =
    filteredRawTeams.length > 0
      ? filteredRawTeams
      : hasExplicitEmptyTeams
        ? []
        : createSeedTeams();

  const normalizeTeam = (rawTeam: unknown, isPracticeDoc = false): Team => {
    const t = asRecord(rawTeam);
    const isHeadToHeadTeam = isPracticeDoc || t.seasonStatus === 'practice';
    const rawMatchInfo = asRecord(t.matchInfo);
    const homeAway: HomeAway = rawMatchInfo.homeAway === 'Away' ? 'Away' : 'Home';
    const rawCheckIn = asString(rawMatchInfo.checkInTime);
    const rawDoubles = asString(rawMatchInfo.doublesTime);
    const rawSingles = asString(rawMatchInfo.singlesTime);
    const normCi = rawCheckIn.trim().toUpperCase();
    const normDt = rawDoubles.trim().toUpperCase();
    const normSt = rawSingles.trim().toUpperCase();
    const upgradeLegacyPracticeTimes =
      isHeadToHeadTeam &&
      ((normCi === '3:45 PM' && normDt === '4:00 PM' && normSt === '5:00 PM') ||
        normCi === '2:45 PM');
    const rawStartTime =
      typeof rawMatchInfo.startTime === 'string' && rawMatchInfo.startTime.trim()
        ? rawMatchInfo.startTime.trim().slice(0, 40)
        : undefined;
    const rawEndTime =
      typeof rawMatchInfo.endTime === 'string' && rawMatchInfo.endTime.trim()
        ? rawMatchInfo.endTime.trim().slice(0, 40)
        : undefined;
    const rawRoundCount =
      rawMatchInfo.roundCount === 1 || rawMatchInfo.roundCount === 2 || rawMatchInfo.roundCount === 3
        ? rawMatchInfo.roundCount
        : undefined;
    const matchInfo = {
      date: asString(rawMatchInfo.date),
      opponent: asString(rawMatchInfo.opponent),
      location: asString(rawMatchInfo.location),
      checkInTime: upgradeLegacyPracticeTimes ? '3:00 PM' : rawCheckIn,
      doublesTime: upgradeLegacyPracticeTimes ? '3:30 PM' : rawDoubles,
      singlesTime: upgradeLegacyPracticeTimes ? '4:00 PM' : rawSingles,
      ...(rawStartTime ? { startTime: rawStartTime } : {}),
      ...(rawEndTime ? { endTime: rawEndTime } : {}),
      ...(rawRoundCount ? { roundCount: rawRoundCount } : {}),
      homeAway,
      locked: Boolean(rawMatchInfo.locked),
      lineupLocked: Boolean(rawMatchInfo.lineupLocked)
    };

    const players: Player[] = Array.isArray(t.players)
      ? t.players.map((rawPlayer) => {
          const p = asRecord(rawPlayer);
          const rawStatus = p.status;
          const status: PlayerStatus =
            rawStatus === 'in' || rawStatus === 'out' || rawStatus === 'pending'
              ? rawStatus
              : p.available === true
                ? 'in'
                : 'out';
          const rawSingle =
            typeof p.parentPhone === 'string' ? p.parentPhone.trim().slice(0, 32) : '';
          const rawList = Array.isArray(p.parentPhones)
            ? p.parentPhones
                .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
                .map((item) => item.trim().slice(0, 32))
            : [];
          const dedupedPhones: string[] = [];
          const seenPhoneKeys = new Set<string>();
          for (const candidate of rawSingle ? [rawSingle, ...rawList] : rawList) {
            const formatted = formatStandardPhone(candidate);
            if (!formatted) continue;
            const digits = formatted.replace(/\D/g, '');
            const key =
              digits.length === 11 && digits.startsWith('1')
                ? digits.slice(1)
                : digits || formatted.toLowerCase();
            if (seenPhoneKeys.has(key)) continue;
            seenPhoneKeys.add(key);
            dedupedPhones.push(formatted);
            if (dedupedPhones.length >= 4) break;
          }
          const parentPhone = dedupedPhones[0] || '';
          const rawGender = p.gender;
          const gender =
            rawGender === 'M' || rawGender === 'F' || rawGender === '' ? rawGender : '';
          const availabilityWindow =
            status === 'in' && (p.availabilityWindow === '1st Hr' || p.availabilityWindow === '2nd Hr')
              ? p.availabilityWindow
              : undefined;
          const rsvpNote =
            typeof p.rsvpNote === 'string' && p.rsvpNote.trim()
              ? p.rsvpNote.trim().slice(0, 120)
              : undefined;
          const rsvpUpdatedAtMs =
            typeof p.rsvpUpdatedAtMs === 'number' && Number.isFinite(p.rsvpUpdatedAtMs) && p.rsvpUpdatedAtMs > 0
              ? p.rsvpUpdatedAtMs
              : undefined;
          const rsvpResponseTs =
            typeof p.rsvpResponseTs === 'number' && Number.isFinite(p.rsvpResponseTs) && p.rsvpResponseTs >= 0
              ? p.rsvpResponseTs
              : undefined;
          const squadTag =
            typeof p.squadTag === 'string' && p.squadTag.trim()
              ? p.squadTag.trim().slice(0, 60)
              : undefined;
          const practicePool =
            typeof p.practicePool === 'string' && p.practicePool.trim()
              ? p.practicePool.trim().replace(/^Pool\s+/i, 'Group ').slice(0, 32)
              : undefined;
          return {
            id: asString(p.id) || uid('p'),
            name: asString(p.name) || 'Player',
            gender,
            ...(parentPhone ? { parentPhone } : {}),
            ...(dedupedPhones.length > 1 ? { parentPhones: dedupedPhones } : {}),
            status,
            available: status === 'in',
            ...(availabilityWindow ? { availabilityWindow } : {}),
            ...(rsvpNote ? { rsvpNote } : {}),
            ...(rsvpUpdatedAtMs ? { rsvpUpdatedAtMs } : {}),
            ...(rsvpResponseTs !== undefined ? { rsvpResponseTs } : {}),
            ...(squadTag ? { squadTag } : {}),
            ...(practicePool ? { practicePool } : {})
          };
        })
      : [];

    const typeCounts: Record<CourtType, number> = { Doubles: 0, Singles: 0, Mixed: 0 };
    const courts: Court[] =
      Array.isArray(t.courts) && t.courts.length > 0
        ? t.courts.map((rawCourt) => {
            const c = asRecord(rawCourt);
            const type: CourtType =
              c.type === 'Singles' || c.type === 'Mixed' ? c.type : 'Doubles';
            typeCounts[type] += 1;
            const courtNum =
              typeof c.number === 'number' && Number.isFinite(c.number) && c.number > 0
                ? c.number
                : typeCounts[type];
            const timeSlot: TimeSlot =
              c.timeSlot === '1st Hr' || c.timeSlot === '2nd Hr' || c.timeSlot === '3rd Hr'
                ? c.timeSlot
                : type === 'Singles'
                  ? '2nd Hr'
                  : '1st Hr';
            const sideSize = type === 'Singles' ? 1 : 2;
            const expectedSlots = isHeadToHeadTeam ? sideSize * 2 : sideSize;
            const rawSlots = Array.isArray(c.slots)
              ? c.slots.map((s) => (typeof s === 'string' ? s : ''))
              : [];
            const normalizedSlots = Array.from(
              { length: expectedSlots },
              (_, idx) => rawSlots[idx] || ''
            );
            const ourScore = c.ourScore != null ? String(c.ourScore) : '';
            const oppScore = c.oppScore != null ? String(c.oppScore) : '';
            const ourTb = c.ourTb != null ? String(c.ourTb) : '';
            const oppTb = c.oppTb != null ? String(c.oppTb) : '';
            const poolName =
              typeof c.poolName === 'string' && c.poolName.trim()
                ? c.poolName.trim().replace(/^Pool\s+/i, 'Group ').slice(0, 32)
                : undefined;
            const rawRoundTime =
              typeof c.roundTime === 'string' && c.roundTime.trim()
                ? c.roundTime.trim().slice(0, 40)
                : undefined;
            const roundTime =
              isHeadToHeadTeam && rawRoundTime
                ? timeSlot === '1st Hr'
                  ? matchInfo.doublesTime || '3:30 PM'
                  : timeSlot === '2nd Hr'
                    ? matchInfo.singlesTime || '4:00 PM'
                    : upgradeLegacyPracticeTimes
                      ? '4:30 PM'
                      : rawRoundTime
                : rawRoundTime;
            return {
              id: asString(c.id) || uid('crt'),
              type,
              label:
                typeof c.label === 'string' && c.label.trim()
                  ? c.label.trim()
                  : `${type} #${courtNum}`,
              timeSlot,
              slots: normalizedSlots,
              oppNames: Array.isArray(c.oppNames)
                ? c.oppNames.map((n) => (typeof n === 'string' ? n : ''))
                : Array.from({ length: sideSize }, () => ''),
              ourScore,
              oppScore,
              ourTb,
              oppTb,
              showTb: Boolean(c.showTb || ourTb || oppTb),
              ...(c.isDefaulted ? { isDefaulted: true } : {}),
              ...(poolName ? { poolName } : {}),
              ...(roundTime ? { roundTime } : {})
            };
          })
        : createDefaultCourts(isHeadToHeadTeam);

    const history: MatchHistoryEntry[] = Array.isArray(t.history)
      ? t.history.map(normalizeMatchEntry)
      : [];

    const deletedHistory: DeletedMatchEntry[] = pruneDeletedHistory(
      Array.isArray(t.deletedHistory)
        ? t.deletedHistory.map((rawDeleted) => {
            const m = asRecord(rawDeleted);
            return {
              ...normalizeMatchEntry(m),
              deletedAt:
                typeof m.deletedAt === 'string' && Number.isFinite(Date.parse(m.deletedAt))
                  ? m.deletedAt
                  : new Date().toISOString()
            };
          })
        : []
    );

    const schedule: ScheduledMatch[] = Array.isArray(t.schedule)
      ? t.schedule
          .map((rawItem): ScheduledMatch | null => {
            if (!rawItem || typeof rawItem !== 'object') return null;
            const s = asRecord(rawItem);
            const date = asString(s.date).trim().slice(0, 64);
            const opponent = asString(s.opponent).trim().slice(0, 120);
            const location = asString(s.location).trim().slice(0, 160);
            if (!date && !opponent && !location) return null;
            const checkInTime = asString(s.checkInTime).trim().slice(0, 40);
            const doublesTime = asString(s.doublesTime).trim().slice(0, 40);
            const singlesTime = asString(s.singlesTime).trim().slice(0, 40);
            return {
              id: sanitizeFirestoreId(s.id, 'sched'),
              date,
              opponent,
              location,
              homeAway: s.homeAway === 'Away' ? 'Away' : 'Home',
              ...(checkInTime ? { checkInTime } : {}),
              ...(doublesTime ? { doublesTime } : {}),
              ...(singlesTime ? { singlesTime } : {})
            };
          })
          .filter((item): item is ScheduledMatch => Boolean(item))
          .slice(0, MAX_SCHEDULE)
      : [];

    const rsvpPollId =
      typeof t.rsvpPollId === 'string' && /^[a-zA-Z0-9_\-]{16,64}$/.test(t.rsvpPollId)
        ? t.rsvpPollId
        : undefined;

    const seasonStatus: SeasonStatus | undefined = isPracticeDoc
      ? 'practice'
      : t.seasonStatus === 'offseason'
        ? 'offseason'
        : undefined;

    const archivedSeasons = normalizeArchivedSeasonsList(
      t.archivedSeasons,
      MAX_ARCHIVED_SEASONS
    );

    return {
      id: isPracticeDoc ? CLUB_PRACTICE_TEAM_ID : sanitizeFirestoreId(t.id, 'team'),
      name: asString(t.name) || (isPracticeDoc ? 'Club Practice' : 'My JTT Team'),
      matchInfo,
      players,
      courts,
      history,
      deletedHistory,
      schedule,
      ...(rsvpPollId ? { rsvpPollId } : {}),
      ...(seasonStatus ? { seasonStatus } : {}),
      ...(archivedSeasons.length > 0 ? { archivedSeasons } : {})
    };
  };

  const teams: Team[] = rawTeams.map((rawTeam) => normalizeTeam(rawTeam, false));
  const practiceSession = rawPracticeCandidate ? normalizeTeam(rawPracticeCandidate, true) : undefined;
  const practiceMode = Boolean(state.practiceMode);

  const normalizedActiveRaw =
    typeof state.activeTeamId === 'string' && state.activeTeamId.trim()
      ? sanitizeFirestoreId(state.activeTeamId, 'team')
      : '';
  const activeTeamId =
    teams.length === 0
      ? ''
      : teams.some((t) => t.id === normalizedActiveRaw)
        ? normalizedActiveRaw
        : teams[0].id;
  // Support legacy backups where custom templates were stored inside each team object
  const activeRawTeam = asRecord(rawTeams.find((rawTeam) => asRecord(rawTeam).id === activeTeamId));
  const fallbackRawTeam = asRecord(
    rawTeams.find((rawTeam) => {
      const candidate = asRecord(rawTeam).templates;
      return candidate && typeof candidate === 'object';
    })
  );
  const legacyTeamTemplates =
    activeRawTeam.templates && typeof activeRawTeam.templates === 'object'
      ? asRecord(activeRawTeam.templates)
      : asRecord(fallbackRawTeam.templates);
  const stateTemplates = asRecord(state.templates);
  const rawTemplates = Object.keys(stateTemplates).length > 0 ? stateTemplates : legacyTeamTemplates;

  const resolveTemplate = (rawVal: unknown, nextDefault: string, legacyDefaults: readonly string[]): string => {
    if (typeof rawVal !== 'string' || !rawVal.trim()) return nextDefault;
    const normalized = rawVal.replace(/\r\n/g, '\n').trim();
    if (legacyDefaults.some((legacy) => legacy.trim() === normalized)) {
      return nextDefault;
    }
    return rawVal;
  };

  const templates = {
    availability: resolveTemplate(
      rawTemplates.availability,
      DEFAULT_AVAILABILITY_TEMPLATE,
      LEGACY_DEFAULT_AVAILABILITY_TEMPLATES
    ),
    followup: resolveTemplate(
      rawTemplates.followup,
      DEFAULT_FOLLOWUP_TEMPLATE,
      LEGACY_DEFAULT_FOLLOWUP_TEMPLATES
    ),
    lineup: resolveTemplate(
      rawTemplates.lineup,
      DEFAULT_LINEUP_TEMPLATE,
      LEGACY_DEFAULT_LINEUP_TEMPLATES
    )
  };
  const syncCode =
    typeof state.syncCode === 'string' && state.syncCode.trim()
      ? state.syncCode.trim()
      : DEFAULT_SYNC_CODE;

  const coachContacts: CoachContact[] = Array.isArray(state.coachContacts)
    ? state.coachContacts
        .map((rawContact): CoachContact | null => {
          if (!rawContact || typeof rawContact !== 'object') return null;
          const c = asRecord(rawContact);
          const name = typeof c.name === 'string' ? c.name.trim().slice(0, 100) : '';
          const rawPhone = typeof c.phone === 'string' ? c.phone.trim().slice(0, 32) : '';
          const phone = formatStandardPhone(rawPhone);
          if (!name || !phone) return null;
          const team = typeof c.team === 'string' ? c.team.trim().slice(0, 120) : '';
          return {
            id: sanitizeFirestoreId(c.id, 'coach'),
            name,
            ...(team ? { team } : {}),
            phone
          };
        })
        .filter((c): c is CoachContact => Boolean(c))
        .slice(0, 100)
    : [];

  const mergedWorkspaceArchives: ArchivedSeason[] = (() => {
    const byId = new Map<string, ArchivedSeason>();
    workspaceArchivedSeasons.forEach((s) => {
      if (s?.id) byId.set(s.id, s);
    });
    teams.forEach((t) => {
      (t.archivedSeasons || []).forEach((s) => {
        if (s?.id && !byId.has(s.id)) {
          byId.set(s.id, {
            ...s,
            teamId: s.teamId || t.id,
            teamName: s.teamName || t.name
          });
        }
      });
    });
    return Array.from(byId.values())
      .sort((a, b) => {
        const ta = Date.parse(a.archivedAt || '');
        const tb = Date.parse(b.archivedAt || '');
        return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
      })
      .slice(0, MAX_WORKSPACE_ARCHIVED_SEASONS);
  })();

  const dedupeNormalizedPhones = (rawSingle: string, rawList: unknown): string[] => {
    const list = Array.isArray(rawList)
      ? rawList
          .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
          .map((item) => item.trim().slice(0, 32))
      : [];
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const candidate of rawSingle ? [rawSingle, ...list] : list) {
      const formatted = formatStandardPhone(candidate);
      if (!formatted) continue;
      const digits = formatted.replace(/\D/g, '');
      const key =
        digits.length === 11 && digits.startsWith('1')
          ? digits.slice(1)
          : digits || formatted.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(formatted);
      if (deduped.length >= 4) break;
    }
    return deduped;
  };

  const clubRoster: ClubRosterMember[] = (() => {
    const byName = new Map<string, ClubRosterMember>();
    const order: string[] = [];

    const upsertEntry = (entry: {
      id?: unknown;
      name: string;
      gender: string;
      phones: string[];
      defaultSquad?: string;
    }) => {
      const cleanName = entry.name.trim().slice(0, 100);
      if (!cleanName) return;
      const key = cleanName.toLowerCase().replace(/\s+/g, ' ');
      const existing = byName.get(key);
      const gender = entry.gender === 'M' || entry.gender === 'F' ? entry.gender : '';
      const defaultSquad = (entry.defaultSquad || '').trim().slice(0, 60);
      if (existing) {
        const mergedPhones = dedupeNormalizedPhones('', [
          ...(existing.parentPhones || (existing.parentPhone ? [existing.parentPhone] : [])),
          ...entry.phones
        ]);
        const nextParentPhone = mergedPhones[0] || '';
        byName.set(key, {
          ...existing,
          gender: existing.gender || gender,
          ...(nextParentPhone ? { parentPhone: nextParentPhone } : {}),
          ...(mergedPhones.length > 1 ? { parentPhones: mergedPhones } : {}),
          ...(existing.defaultSquad || defaultSquad
            ? { defaultSquad: existing.defaultSquad || defaultSquad }
            : {})
        });
        return;
      }
      const parentPhone = entry.phones[0] || '';
      byName.set(key, {
        id: sanitizeFirestoreId(entry.id, 'club'),
        name: cleanName,
        gender,
        ...(parentPhone ? { parentPhone } : {}),
        ...(entry.phones.length > 1 ? { parentPhones: entry.phones } : {}),
        ...(defaultSquad ? { defaultSquad } : {})
      });
      order.push(key);
    };

    if (Array.isArray(state.clubRoster)) {
      state.clubRoster.forEach((rawMember) => {
        if (!rawMember || typeof rawMember !== 'object') return;
        const m = asRecord(rawMember);
        const name = typeof m.name === 'string' ? m.name.trim().slice(0, 100) : '';
        if (!name) return;
        const rawSingle = typeof m.parentPhone === 'string' ? m.parentPhone.trim().slice(0, 32) : '';
        const phones = dedupeNormalizedPhones(rawSingle, m.parentPhones);
        const rawGender = typeof m.gender === 'string' ? m.gender : '';
        const defaultSquad = typeof m.defaultSquad === 'string' ? m.defaultSquad.trim().slice(0, 60) : '';
        upsertEntry({ id: m.id, name, gender: rawGender, phones, defaultSquad });
      });
    }

    // Harvest from active teams & practice session so contacts never get lost on archive/mode switch
    teams.forEach((t) => {
      const teamLabel = (t.name || '').trim().slice(0, 60);
      t.players.forEach((p) => {
        const phones = dedupeNormalizedPhones(p.parentPhone || '', p.parentPhones);
        upsertEntry({
          id: p.id,
          name: p.name,
          gender: p.gender,
          phones,
          defaultSquad: teamLabel
        });
      });
    });

    if (practiceSession) {
      practiceSession.players.forEach((p) => {
        const phones = dedupeNormalizedPhones(p.parentPhone || '', p.parentPhones);
        upsertEntry({
          id: p.id,
          name: p.name,
          gender: p.gender,
          phones,
          defaultSquad: p.squadTag && p.squadTag !== 'Guest' ? p.squadTag : ''
        });
      });
    }

    return order
      .map((k) => byName.get(k)!)
      .slice(0, MAX_CLUB_ROSTER);
  })();

  const rawPreset = asRecord(state.matchplayPreset);
  const practiceR3Court = practiceSession?.courts.find((c) => c.timeSlot === '3rd Hr' && c.roundTime?.trim());
  const poolStyle: MatchplayPoolStyle =
    rawPreset.poolStyle === 'mix-all' ? 'mix-all' : 'by-squad';
  const messageGroupBy: MatchplayMessageGroupBy =
    rawPreset.messageGroupBy === 'round' ? 'round' : 'pool';
  const matchplayPreset: MatchplayPreset = {
    sessionLabel:
      (typeof rawPreset.sessionLabel === 'string' ? rawPreset.sessionLabel.trim().slice(0, 120) : '') ||
      (practiceSession?.matchInfo.opponent || '').trim().slice(0, 120) ||
      DEFAULT_MATCHPLAY_PRESET.sessionLabel,
    location:
      typeof rawPreset.location === 'string'
        ? rawPreset.location.trim().slice(0, 160)
        : (practiceSession?.matchInfo.location || '').trim().slice(0, 160),
    startTime:
      (typeof rawPreset.startTime === 'string' ? rawPreset.startTime.trim().slice(0, 40) : '') ||
      (practiceSession?.matchInfo.startTime || '').trim().slice(0, 40) ||
      DEFAULT_MATCHPLAY_PRESET.startTime,
    endTime:
      (typeof rawPreset.endTime === 'string' ? rawPreset.endTime.trim().slice(0, 40) : '') ||
      (practiceSession?.matchInfo.endTime || '').trim().slice(0, 40) ||
      DEFAULT_MATCHPLAY_PRESET.endTime,
    roundCount:
      rawPreset.roundCount === 1 || rawPreset.roundCount === 2 || rawPreset.roundCount === 3
        ? rawPreset.roundCount
        : practiceSession?.matchInfo.roundCount === 1 ||
            practiceSession?.matchInfo.roundCount === 2 ||
            practiceSession?.matchInfo.roundCount === 3
          ? practiceSession.matchInfo.roundCount
          : DEFAULT_MATCHPLAY_PRESET.roundCount,
    warmupTime:
      typeof rawPreset.warmupTime === 'string'
        ? rawPreset.warmupTime.trim().slice(0, 40)
        : (practiceSession?.matchInfo.checkInTime || '').trim().slice(0, 40) || DEFAULT_MATCHPLAY_PRESET.warmupTime,
    r1Time:
      (typeof rawPreset.r1Time === 'string' ? rawPreset.r1Time.trim().slice(0, 40) : '') ||
      (practiceSession?.matchInfo.doublesTime || '').trim().slice(0, 40) ||
      DEFAULT_MATCHPLAY_PRESET.r1Time,
    r2Time:
      (typeof rawPreset.r2Time === 'string' ? rawPreset.r2Time.trim().slice(0, 40) : '') ||
      (practiceSession?.matchInfo.singlesTime || '').trim().slice(0, 40) ||
      DEFAULT_MATCHPLAY_PRESET.r2Time,
    r3Time:
      (typeof rawPreset.r3Time === 'string' ? rawPreset.r3Time.trim().slice(0, 40) : '') ||
      (practiceR3Court?.roundTime || '').trim().slice(0, 40) ||
      DEFAULT_MATCHPLAY_PRESET.r3Time,
    poolStyle,
    defaultFormat: rawPreset.defaultFormat === 'Singles' ? 'Singles' : 'Doubles',
    preferredGroupSize:
      typeof rawPreset.preferredGroupSize === 'number' &&
      Number.isInteger(rawPreset.preferredGroupSize) &&
      rawPreset.preferredGroupSize >= 2 &&
      rawPreset.preferredGroupSize <= 8
        ? rawPreset.preferredGroupSize
        : DEFAULT_MATCHPLAY_PRESET.preferredGroupSize,
    maxCourts:
      typeof rawPreset.maxCourts === 'number' &&
      Number.isInteger(rawPreset.maxCourts) &&
      rawPreset.maxCourts >= 0 &&
      rawPreset.maxCourts <= 12
        ? rawPreset.maxCourts
        : DEFAULT_MATCHPLAY_PRESET.maxCourts,
    messageGroupBy,
    messageTemplate: resolveTemplate(
      rawPreset.messageTemplate,
      DEFAULT_MATCHPLAY_TEMPLATE,
      LEGACY_DEFAULT_MATCHPLAY_TEMPLATES
    ).slice(0, 5000),
    availabilityTemplate: resolveTemplate(
      rawPreset.availabilityTemplate,
      DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE,
      LEGACY_DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATES
    ).slice(0, 5000),
    followupTemplate: resolveTemplate(
      rawPreset.followupTemplate,
      DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE,
      LEGACY_DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATES
    ).slice(0, 5000)
  };

  return {
    teams,
    activeTeamId,
    templates,
    syncCode,
    coachContacts,
    ...(clubRoster.length > 0 ? { clubRoster } : {}),
    matchplayPreset,
    ...(practiceMode ? { practiceMode: true } : {}),
    ...(practiceSession ? { practiceSession } : {}),
    ...(mergedWorkspaceArchives.length > 0 ? { archivedSeasons: mergedWorkspaceArchives } : {})
  };
};
