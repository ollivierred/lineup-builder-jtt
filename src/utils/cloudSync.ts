import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import {
  DEFAULT_AVAILABILITY_TEMPLATE,
  DEFAULT_FOLLOWUP_TEMPLATE,
  DEFAULT_LINEUP_TEMPLATE,
  DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE,
  DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE,
  DEFAULT_MATCHPLAY_PRESET,
  DEFAULT_MATCHPLAY_TEMPLATE,
  DEFAULT_SYNC_CODE
} from '../constants';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type { AppAccessMode, AppState, ArchivedSeason, ClubRosterMember, CoachContact, Court, DeletedMatchEntry, MatchHistoryEntry, MatchplayPreset, Player, ScheduledMatch, Team, Templates } from '../types';
import { CLUB_PRACTICE_TEAM_ID, MAX_ARCHIVED_SEASONS, MAX_CLUB_ROSTER, MAX_DELETED_HISTORY, MAX_SCHEDULE, MAX_WORKSPACE_ARCHIVED_SEASONS, formatStandardPhone, normalizeState, pruneDeletedHistory, sanitizeFirestoreId } from './storage';
import {
  MAX_EDITOR_EMAILS,
  computeAllTeamSignatures,
  computeStateSignature,
  computeTeamSignature,
  computeWorkspaceMetaSignature,
  isValidCoachEmail,
  normalizeEmail,
  sanitizeEditorEmails
} from './syncSignatures';

export {
  computeAllTeamSignatures,
  computeStateSignature,
  computeTeamSignature,
  computeWorkspaceMetaSignature,
  isValidCoachEmail,
  normalizeEmail,
  sanitizeEditorEmails
};

const MAX_ID_LEN = 128;
const MAX_TEAM_NAME = 120;
const MAX_TEMPLATE_LEN = 5000;
const MAX_PLAYERS = 100;
const MAX_COURTS = 30;
const MAX_HISTORY = 200;
const MAX_COACH_CONTACTS = 100;

const clampStr = (val: unknown, maxLen: number): string => {
  if (typeof val !== 'string') return '';
  return val.slice(0, maxLen);
};

export interface CloudWorkspaceDoc {
  ownerId: string;
  activeTeamId: string;
  syncCode: string;
  templates: Templates;
  coachContacts?: CoachContact[];
  clubRoster?: ClubRosterMember[];
  matchplayPreset?: MatchplayPreset;
  practiceMode?: boolean;
  archivedSeasons?: ArchivedSeason[];
  editorEmails: string[];
}

export interface CloudTeamDoc extends Team {
  ownerId: string;
  order: number;
  editorEmails: string[];
}

export type CoachInviteStatus = 'pending' | 'requested' | 'accepted' | 'declined';
export type CoachInviteMode = 'email' | 'link';

export interface CoachInviteRecord {
  id: string;
  workspaceOwnerId: string;
  ownerName: string;
  coachEmail: string;
  inviteMode?: CoachInviteMode;
  inviteeName?: string;
  status: CoachInviteStatus;
  coachName?: string;
  coachUid?: string;
  respondedAtMs?: number;
}

const sanitizePlayer = (p: Player): Player => {
  const rawSingle = clampStr(p.parentPhone, 32).trim();
  const rawList = Array.isArray(p.parentPhones)
    ? p.parentPhones
        .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
        .map((item) => clampStr(item.trim(), 32))
    : [];
  const dedupedPhones: string[] = [];
  const seenKeys = new Set<string>();
  for (const candidate of rawSingle ? [rawSingle, ...rawList] : rawList) {
    const formatted = formatStandardPhone(candidate);
    if (!formatted) continue;
    const digits = formatted.replace(/\D/g, '');
    const key = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits || formatted.toLowerCase();
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    dedupedPhones.push(formatted);
    if (dedupedPhones.length >= 4) break;
  }
  const parentPhone = dedupedPhones[0] || '';
  const status = p.status === 'in' || p.status === 'out' || p.status === 'pending' ? p.status : 'pending';
  const availabilityWindow =
    status === 'in' && (p.availabilityWindow === '1st Hr' || p.availabilityWindow === '2nd Hr')
      ? p.availabilityWindow
      : undefined;
  const rsvpNote = clampStr(p.rsvpNote, 120).trim();
  const rsvpUpdatedAtMs =
    typeof p.rsvpUpdatedAtMs === 'number' && Number.isFinite(p.rsvpUpdatedAtMs) && p.rsvpUpdatedAtMs > 0
      ? p.rsvpUpdatedAtMs
      : undefined;
  const squadTag = clampStr(p.squadTag, 60).trim();
  const practicePool = clampStr(p.practicePool, 32).trim();
  return {
    id: sanitizeFirestoreId(p.id, 'p'),
    name: clampStr(p.name, 100) || 'Player',
    gender: clampStr(p.gender, 16),
    ...(parentPhone ? { parentPhone } : {}),
    ...(dedupedPhones.length > 1 ? { parentPhones: dedupedPhones } : {}),
    status,
    available: status === 'in',
    ...(availabilityWindow ? { availabilityWindow } : {}),
    ...(rsvpNote ? { rsvpNote } : {}),
    ...(rsvpUpdatedAtMs ? { rsvpUpdatedAtMs } : {}),
    ...(squadTag ? { squadTag } : {}),
    ...(practicePool ? { practicePool } : {})
  };
};

const sanitizeCourt = (c: Court): Court => {
  const poolName = clampStr(c.poolName, 32).trim();
  const roundTime = clampStr(c.roundTime, 40).trim();
  return {
    id: sanitizeFirestoreId(c.id, 'crt'),
    type: c.type === 'Singles' || c.type === 'Mixed' ? c.type : 'Doubles',
    label: clampStr(c.label, 64) || 'Doubles #1',
    timeSlot: c.timeSlot === '3rd Hr' ? '3rd Hr' : c.timeSlot === '2nd Hr' ? '2nd Hr' : '1st Hr',
    slots: (Array.isArray(c.slots) ? c.slots : []).slice(0, 4).map((s) => clampStr(s, MAX_ID_LEN)),
    oppNames: (Array.isArray(c.oppNames) ? c.oppNames : []).slice(0, 4).map((n) => clampStr(n, 100)),
    ourScore: clampStr(c.ourScore, 8),
    oppScore: clampStr(c.oppScore, 8),
    ourTb: clampStr(c.ourTb, 8),
    oppTb: clampStr(c.oppTb, 8),
    showTb: Boolean(c.showTb || c.ourTb || c.oppTb),
    ...(c.isDefaulted ? { isDefaulted: true } : {}),
    ...(poolName ? { poolName } : {}),
    ...(roundTime ? { roundTime } : {})
  };
};

const sanitizeHistory = (h: MatchHistoryEntry): MatchHistoryEntry => {
  const loggedByUid = typeof h.loggedByUid === 'string' ? clampStr(h.loggedByUid.trim(), MAX_ID_LEN) : '';
  const loggedByName = typeof h.loggedByName === 'string' ? clampStr(h.loggedByName.trim(), 80) : '';
  const loggedAtMs =
    typeof h.loggedAtMs === 'number' && Number.isFinite(h.loggedAtMs) && h.loggedAtMs > 0
      ? Math.round(h.loggedAtMs)
      : undefined;
  return {
    id: sanitizeFirestoreId(h.id, 'match'),
    date: clampStr(h.date, 64),
    opponent: clampStr(h.opponent, 120),
    homeAway: h.homeAway === 'Away' ? 'Away' : 'Home',
    result: h.result === 'W' || h.result === 'L' || h.result === 'T' ? h.result : '',
    scoreSummary: clampStr(h.scoreSummary, 32),
    entries: (Array.isArray(h.entries) ? h.entries : []).slice(0, 60).map((e) => ({
      playerId: clampStr(e.playerId, MAX_ID_LEN),
      format: clampStr(e.format, 32) || 'Doubles',
      ...(typeof e.court === 'string' && e.court ? { court: clampStr(e.court, 64) } : {}),
      ...(typeof e.ourScore === 'string' && e.ourScore ? { ourScore: clampStr(e.ourScore, 8) } : {}),
      ...(typeof e.oppScore === 'string' && e.oppScore ? { oppScore: clampStr(e.oppScore, 8) } : {})
    })),
    ...(Array.isArray(h.availablePlayerIds)
      ? { availablePlayerIds: h.availablePlayerIds.slice(0, MAX_PLAYERS).map((id) => clampStr(id, MAX_ID_LEN)) }
      : {}),
    ...(loggedByUid ? { loggedByUid } : {}),
    ...(loggedByName ? { loggedByName } : {}),
    ...(loggedAtMs ? { loggedAtMs } : {})
  };
};

const sanitizeDeletedHistory = (h: DeletedMatchEntry): DeletedMatchEntry => ({
  ...sanitizeHistory(h),
  deletedAt:
    typeof h.deletedAt === 'string' && Number.isFinite(Date.parse(h.deletedAt))
      ? clampStr(h.deletedAt, 64)
      : new Date().toISOString()
});

const sanitizeScheduledMatch = (s: ScheduledMatch): ScheduledMatch => {
  const checkInTime = clampStr(s.checkInTime, 40).trim();
  const doublesTime = clampStr(s.doublesTime, 40).trim();
  const singlesTime = clampStr(s.singlesTime, 40).trim();
  return {
    id: sanitizeFirestoreId(s.id, 'sched'),
    date: clampStr(s.date, 64).trim(),
    opponent: clampStr(s.opponent, 120).trim(),
    location: clampStr(s.location, 160).trim(),
    homeAway: s.homeAway === 'Away' ? 'Away' : 'Home',
    ...(checkInTime ? { checkInTime } : {}),
    ...(doublesTime ? { doublesTime } : {}),
    ...(singlesTime ? { singlesTime } : {})
  };
};

const sanitizeArchivedSeason = (s: ArchivedSeason): ArchivedSeason => {
  const nonNegInt = (n: unknown): number =>
    typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  const matches = (Array.isArray(s.matches) ? s.matches : []).slice(0, MAX_HISTORY).map(sanitizeHistory);
  const teamId =
    typeof s.teamId === 'string' && s.teamId.trim()
      ? sanitizeFirestoreId(s.teamId, 'team')
      : undefined;
  const teamName =
    typeof s.teamName === 'string' && s.teamName.trim()
      ? clampStr(s.teamName.trim(), MAX_TEAM_NAME)
      : undefined;
  return {
    id: sanitizeFirestoreId(s.id, 'season'),
    ...(teamId ? { teamId } : {}),
    ...(teamName ? { teamName } : {}),
    label: clampStr(s.label, 80).trim() || 'Past Season',
    archivedAt:
      typeof s.archivedAt === 'string' && Number.isFinite(Date.parse(s.archivedAt))
        ? clampStr(s.archivedAt, 64)
        : new Date().toISOString(),
    record: {
      wins: nonNegInt(s.record?.wins),
      losses: nonNegInt(s.record?.losses),
      ties: nonNegInt(s.record?.ties),
      total: nonNegInt(s.record?.total) || matches.length
    },
    matches,
    playerSummaries: (Array.isArray(s.playerSummaries) ? s.playerSummaries : [])
      .slice(0, MAX_PLAYERS)
      .map((ps) => ({
        playerId: sanitizeFirestoreId(ps.playerId, 'p'),
        name: clampStr(ps.name, 100).trim() || 'Player',
        totalPlayed: nonNegInt(ps.totalPlayed),
        doubles: nonNegInt(ps.doubles),
        singles: nonNegInt(ps.singles),
        mixed: nonNegInt(ps.mixed),
        timesOut: nonNegInt(ps.timesOut),
        gamesWon: nonNegInt(ps.gamesWon)
      }))
  };
};

export const sanitizeStateForCloud = (state: AppState): AppState => {
  const normalized = normalizeState(state);
  const idMap = new Map<string, string>();
  const sanitizeTeam = (t: Team, isPracticeDoc = false): Team => {
    const cleanId = isPracticeDoc ? CLUB_PRACTICE_TEAM_ID : sanitizeFirestoreId(t.id, 'team');
    if (!isPracticeDoc) idMap.set(t.id, cleanId);
    const archivedSeasons = (t.archivedSeasons || [])
      .slice(0, MAX_ARCHIVED_SEASONS)
      .map(sanitizeArchivedSeason);
    return {
      id: cleanId,
      name: clampStr(t.name.trim(), MAX_TEAM_NAME) || (isPracticeDoc ? 'Club Practice' : 'My JTT Team'),
      matchInfo: {
        date: clampStr(t.matchInfo.date, 64),
        opponent: clampStr(t.matchInfo.opponent, 120),
        location: clampStr(t.matchInfo.location, 160),
        homeAway: t.matchInfo.homeAway === 'Away' ? 'Away' : 'Home',
        checkInTime: clampStr(t.matchInfo.checkInTime, 40),
        doublesTime: clampStr(t.matchInfo.doublesTime, 40),
        singlesTime: clampStr(t.matchInfo.singlesTime, 40),
        ...(typeof t.matchInfo.startTime === 'string' && t.matchInfo.startTime.trim()
          ? { startTime: clampStr(t.matchInfo.startTime.trim(), 40) }
          : {}),
        ...(typeof t.matchInfo.endTime === 'string' && t.matchInfo.endTime.trim()
          ? { endTime: clampStr(t.matchInfo.endTime.trim(), 40) }
          : {}),
        ...(t.matchInfo.roundCount === 1 || t.matchInfo.roundCount === 2 || t.matchInfo.roundCount === 3
          ? { roundCount: t.matchInfo.roundCount }
          : {}),
        locked: Boolean(t.matchInfo.locked),
        lineupLocked: Boolean(t.matchInfo.lineupLocked)
      },
      players: t.players.slice(0, MAX_PLAYERS).map(sanitizePlayer),
      courts: t.courts.slice(0, MAX_COURTS).map(sanitizeCourt),
      history: t.history.slice(0, MAX_HISTORY).map(sanitizeHistory),
      deletedHistory: pruneDeletedHistory(
        (t.deletedHistory || []).slice(0, MAX_DELETED_HISTORY).map(sanitizeDeletedHistory)
      ),
      schedule: (t.schedule || []).slice(0, MAX_SCHEDULE).map(sanitizeScheduledMatch),
      ...(typeof t.rsvpPollId === 'string' && /^[a-zA-Z0-9_\-]{16,64}$/.test(t.rsvpPollId)
        ? { rsvpPollId: t.rsvpPollId }
        : {}),
      ...(isPracticeDoc
        ? { seasonStatus: 'practice' as const }
        : t.seasonStatus === 'offseason'
          ? { seasonStatus: 'offseason' as const }
          : {}),
      ...(archivedSeasons.length > 0 ? { archivedSeasons } : {})
    };
  };

  const teams: Team[] = normalized.teams
    .filter((t) => t.id !== CLUB_PRACTICE_TEAM_ID)
    .slice(0, 99)
    .map((t) => sanitizeTeam(t, false));

  const practiceSession = normalized.practiceSession
    ? sanitizeTeam(normalized.practiceSession, true)
    : undefined;

  const mappedActiveId = idMap.get(normalized.activeTeamId);
  const activeTeamId =
    teams.length === 0
      ? ''
      : mappedActiveId && teams.some((t) => t.id === mappedActiveId)
        ? mappedActiveId
        : teams[0].id;
  const workspaceArchivedSeasons = (normalized.archivedSeasons || [])
    .slice(0, MAX_WORKSPACE_ARCHIVED_SEASONS)
    .map(sanitizeArchivedSeason);

  const sanitizeCoachContacts = (list: unknown): CoachContact[] => {
    if (!Array.isArray(list)) return [];
    const out: CoachContact[] = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<CoachContact>;
      const name = clampStr(rec.name, 100).trim();
      const phone = formatStandardPhone(clampStr(rec.phone, 32).trim());
      if (!name || !phone) continue;
      const team = clampStr(rec.team, 120).trim();
      out.push({
        id: sanitizeFirestoreId(rec.id, 'coach'),
        name,
        ...(team ? { team } : {}),
        phone
      });
      if (out.length >= MAX_COACH_CONTACTS) break;
    }
    return out;
  };

  const sanitizeClubRoster = (list: unknown): ClubRosterMember[] => {
    if (!Array.isArray(list)) return [];
    const out: ClubRosterMember[] = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<ClubRosterMember>;
      const name = clampStr(rec.name, 100).trim();
      if (!name) continue;
      const rawSingle = clampStr(rec.parentPhone, 32).trim();
      const rawList = Array.isArray(rec.parentPhones)
        ? rec.parentPhones
            .filter((p): p is string => typeof p === 'string' && Boolean(p.trim()))
            .map((p) => clampStr(p.trim(), 32))
        : [];
      const dedupedPhones: string[] = [];
      const seenKeys = new Set<string>();
      for (const candidate of rawSingle ? [rawSingle, ...rawList] : rawList) {
        const formatted = formatStandardPhone(candidate);
        if (!formatted) continue;
        const digits = formatted.replace(/\D/g, '');
        const key = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits || formatted.toLowerCase();
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        dedupedPhones.push(formatted);
        if (dedupedPhones.length >= 4) break;
      }
      const parentPhone = dedupedPhones[0] || '';
      const defaultSquad = clampStr(rec.defaultSquad, 60).trim();
      out.push({
        id: sanitizeFirestoreId(rec.id, 'club'),
        name,
        gender: rec.gender === 'M' || rec.gender === 'F' ? rec.gender : '',
        ...(parentPhone ? { parentPhone } : {}),
        ...(dedupedPhones.length > 1 ? { parentPhones: dedupedPhones } : {}),
        ...(defaultSquad ? { defaultSquad } : {})
      });
      if (out.length >= MAX_CLUB_ROSTER) break;
    }
    return out;
  };

  const rawPreset = normalized.matchplayPreset || DEFAULT_MATCHPLAY_PRESET;
  const matchplayPreset: MatchplayPreset = {
    sessionLabel: clampStr(rawPreset.sessionLabel, 120).trim() || DEFAULT_MATCHPLAY_PRESET.sessionLabel,
    location: clampStr(rawPreset.location, 160).trim(),
    ...(typeof rawPreset.startTime === 'string' && rawPreset.startTime.trim()
      ? { startTime: clampStr(rawPreset.startTime.trim(), 40) }
      : {}),
    ...(typeof rawPreset.endTime === 'string' && rawPreset.endTime.trim()
      ? { endTime: clampStr(rawPreset.endTime.trim(), 40) }
      : {}),
    ...(rawPreset.roundCount === 1 || rawPreset.roundCount === 2 || rawPreset.roundCount === 3
      ? { roundCount: rawPreset.roundCount }
      : {}),
    warmupTime: clampStr(rawPreset.warmupTime, 40).trim(),
    r1Time: clampStr(rawPreset.r1Time, 40).trim() || DEFAULT_MATCHPLAY_PRESET.r1Time,
    r2Time: clampStr(rawPreset.r2Time, 40).trim() || DEFAULT_MATCHPLAY_PRESET.r2Time,
    r3Time: clampStr(rawPreset.r3Time, 40).trim() || DEFAULT_MATCHPLAY_PRESET.r3Time,
    poolStyle: rawPreset.poolStyle === 'mix-all' ? 'mix-all' : 'by-squad',
    messageGroupBy: rawPreset.messageGroupBy === 'round' ? 'round' : 'pool',
    messageTemplate:
      clampStr(rawPreset.messageTemplate, MAX_TEMPLATE_LEN).trim()
        ? clampStr(rawPreset.messageTemplate, MAX_TEMPLATE_LEN)
        : DEFAULT_MATCHPLAY_TEMPLATE,
    availabilityTemplate:
      clampStr(rawPreset.availabilityTemplate, MAX_TEMPLATE_LEN).trim()
        ? clampStr(rawPreset.availabilityTemplate, MAX_TEMPLATE_LEN)
        : DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE,
    followupTemplate:
      clampStr(rawPreset.followupTemplate, MAX_TEMPLATE_LEN).trim()
        ? clampStr(rawPreset.followupTemplate, MAX_TEMPLATE_LEN)
        : DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE
  };

  const clubRoster = sanitizeClubRoster(normalized.clubRoster);

  return {
    teams,
    activeTeamId,
    syncCode: clampStr(normalized.syncCode || DEFAULT_SYNC_CODE, MAX_ID_LEN),
    templates: {
      availability: clampStr(normalized.templates.availability || DEFAULT_AVAILABILITY_TEMPLATE, MAX_TEMPLATE_LEN),
      followup: clampStr(normalized.templates.followup || DEFAULT_FOLLOWUP_TEMPLATE, MAX_TEMPLATE_LEN),
      lineup: clampStr(normalized.templates.lineup || DEFAULT_LINEUP_TEMPLATE, MAX_TEMPLATE_LEN)
    },
    coachContacts: sanitizeCoachContacts(normalized.coachContacts),
    ...(clubRoster.length > 0 ? { clubRoster } : {}),
    matchplayPreset,
    ...(normalized.practiceMode ? { practiceMode: true } : {}),
    ...(practiceSession ? { practiceSession } : {}),
    ...(workspaceArchivedSeasons.length > 0 ? { archivedSeasons: workspaceArchivedSeasons } : {})
  };
};

export interface PushCloudOptions {
  workspaceOwnerId: string;
  actorUid: string;
  isOwner: boolean;
  editorEmails: string[];
  knownWorkspaceExists: boolean;
  knownCloudTeamIds: Set<string>;
  lastSyncedWorkspaceSig: string;
  lastSyncedTeamSigs: Map<string, string>;
  forceAll?: boolean;
}

export interface PushCloudResult {
  workspaceExists: boolean;
  cloudTeamIds: Set<string>;
  sanitizedState: AppState;
  workspaceSig: string;
  teamSigs: Map<string, string>;
}

export async function pushStateToCloud(state: AppState, options: PushCloudOptions): Promise<PushCloudResult> {
  const { workspaceOwnerId, actorUid, isOwner, knownCloudTeamIds, forceAll } = options;
  const clean = sanitizeStateForCloud(state);
  const cleanEditors = sanitizeEditorEmails(options.editorEmails);
  const workspacePath = `users/${workspaceOwnerId}`;
  const workspaceRef = doc(db, 'users', workspaceOwnerId);

  let workspaceExists = options.knownWorkspaceExists;
  if (!workspaceExists) {
    try {
      const existingSnap = await getDoc(workspaceRef);
      workspaceExists = existingSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, workspacePath);
    }
  }

  const nextWorkspaceSig = computeWorkspaceMetaSignature(clean, isOwner);

  if (!workspaceExists) {
    if (!isOwner) {
      throw new Error('Shared workspace no longer exists.');
    }
    try {
      await setDoc(workspaceRef, {
        ownerId: workspaceOwnerId,
        activeTeamId: clean.activeTeamId,
        syncCode: clean.syncCode,
        templates: clean.templates,
        coachContacts: clean.coachContacts || [],
        clubRoster: clean.clubRoster || [],
        matchplayPreset: clean.matchplayPreset || DEFAULT_MATCHPLAY_PRESET,
        practiceMode: Boolean(clean.practiceMode),
        archivedSeasons: clean.archivedSeasons || [],
        editorEmails: cleanEditors,
        updatedByUid: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      workspaceExists = true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, workspacePath);
    }
  } else if (isOwner && (forceAll || nextWorkspaceSig !== options.lastSyncedWorkspaceSig)) {
    try {
      await updateDoc(workspaceRef, {
        activeTeamId: clean.activeTeamId,
        syncCode: clean.syncCode,
        templates: clean.templates,
        coachContacts: clean.coachContacts || [],
        clubRoster: clean.clubRoster || [],
        matchplayPreset: clean.matchplayPreset || DEFAULT_MATCHPLAY_PRESET,
        practiceMode: Boolean(clean.practiceMode),
        archivedSeasons: clean.archivedSeasons || [],
        editorEmails: cleanEditors,
        updatedByUid: actorUid,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, workspacePath);
    }
  }

  const nextCloudIds = new Set<string>();
  const nextTeamSigs = new Map<string, string>(options.lastSyncedTeamSigs);
  const teamsToSync: Array<{ team: Team; order: number }> = clean.teams.map((team, idx) => ({
    team,
    order: idx
  }));
  if (clean.practiceSession) {
    teamsToSync.push({ team: clean.practiceSession, order: 99 });
  }

  for (let i = 0; i < teamsToSync.length; i++) {
    const { team, order: idx } = teamsToSync[i];
    const teamPath = `users/${workspaceOwnerId}/teams/${team.id}`;
    const teamRef = doc(db, 'users', workspaceOwnerId, 'teams', team.id);
    const teamSig = computeTeamSignature(team, idx);
    nextCloudIds.add(team.id);

    if (knownCloudTeamIds.has(team.id)) {
      if (forceAll || options.lastSyncedTeamSigs.get(team.id) !== teamSig) {
        try {
          if (isOwner) {
            await updateDoc(teamRef, {
              name: team.name,
              order: idx,
              matchInfo: team.matchInfo,
              players: team.players,
              courts: team.courts,
              history: team.history,
              deletedHistory: team.deletedHistory || [],
              schedule: team.schedule || [],
              rsvpPollId: team.rsvpPollId || '',
              seasonStatus: team.seasonStatus || 'active',
              archivedSeasons: team.archivedSeasons || [],
              editorEmails: cleanEditors,
              updatedByUid: actorUid,
              updatedAt: serverTimestamp()
            });
          } else {
            await updateDoc(teamRef, {
              matchInfo: team.matchInfo,
              courts: team.courts,
              history: team.history,
              updatedByUid: actorUid,
              updatedAt: serverTimestamp()
            });
          }
          nextTeamSigs.set(team.id, teamSig);
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, teamPath);
        }
      }
    } else if (isOwner) {
      try {
        await setDoc(teamRef, {
          id: team.id,
          ownerId: workspaceOwnerId,
          name: team.name,
          order: idx,
          matchInfo: team.matchInfo,
          players: team.players,
          courts: team.courts,
          history: team.history,
          deletedHistory: team.deletedHistory || [],
          schedule: team.schedule || [],
          rsvpPollId: team.rsvpPollId || '',
          seasonStatus: team.seasonStatus || 'active',
          archivedSeasons: team.archivedSeasons || [],
          editorEmails: cleanEditors,
          updatedByUid: actorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        nextTeamSigs.set(team.id, teamSig);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, teamPath);
      }
    }
  }

  if (isOwner) {
    for (const oldId of knownCloudTeamIds) {
      if (!nextCloudIds.has(oldId)) {
        const oldPath = `users/${workspaceOwnerId}/teams/${oldId}`;
        try {
          await deleteDoc(doc(db, 'users', workspaceOwnerId, 'teams', oldId));
          nextTeamSigs.delete(oldId);
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, oldPath);
        }
      }
    }
  } else {
    for (const existingId of knownCloudTeamIds) {
      nextCloudIds.add(existingId);
    }
  }

  return {
    workspaceExists,
    cloudTeamIds: nextCloudIds,
    sanitizedState: clean,
    workspaceSig: nextWorkspaceSig,
    teamSigs: nextTeamSigs
  };
}

export async function bootstrapCloudWorkspace(
  workspaceOwnerId: string,
  actorUid: string,
  actorEmailLower: string,
  localState: AppState
): Promise<{
  mode: 'uploaded' | 'loaded' | 'missing_shared';
  workspaceExists: boolean;
  cloudTeamIds: Set<string>;
  editorEmails: string[];
  sanitizedState: AppState;
  workspaceSig: string;
  teamSigs: Map<string, string>;
}> {
  const isOwner = workspaceOwnerId === actorUid;
  const workspacePath = `users/${workspaceOwnerId}`;
  const workspaceRef = doc(db, 'users', workspaceOwnerId);
  let snap;
  try {
    snap = await getDoc(workspaceRef);
  } catch (error) {
    if (!isOwner) {
      return {
        mode: 'missing_shared',
        workspaceExists: false,
        cloudTeamIds: new Set(),
        editorEmails: [],
        sanitizedState: sanitizeStateForCloud(localState),
        workspaceSig: '',
        teamSigs: new Map()
      };
    }
    handleFirestoreError(error, OperationType.GET, workspacePath);
  }

  if (!snap.exists()) {
    if (!isOwner) {
      return {
        mode: 'missing_shared',
        workspaceExists: false,
        cloudTeamIds: new Set(),
        editorEmails: [],
        sanitizedState: sanitizeStateForCloud(localState),
        workspaceSig: '',
        teamSigs: new Map()
      };
    }
    const pushed = await pushStateToCloud(localState, {
      workspaceOwnerId,
      actorUid,
      isOwner: true,
      editorEmails: [],
      knownWorkspaceExists: false,
      knownCloudTeamIds: new Set(),
      lastSyncedWorkspaceSig: '',
      lastSyncedTeamSigs: new Map(),
      forceAll: true
    });
    return {
      mode: 'uploaded',
      editorEmails: [],
      ...pushed
    };
  }

  const workspaceData = snap.data() as Partial<CloudWorkspaceDoc>;
  const editorEmails = sanitizeEditorEmails(workspaceData.editorEmails);

  const teamsPath = `users/${workspaceOwnerId}/teams`;
  const teamsQuery = isOwner
    ? query(collection(db, 'users', workspaceOwnerId, 'teams'), where('ownerId', '==', workspaceOwnerId))
    : query(collection(db, 'users', workspaceOwnerId, 'teams'), where('editorEmails', 'array-contains', actorEmailLower));

  let teamsSnap;
  try {
    teamsSnap = await getDocs(teamsQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, teamsPath);
  }

  const existingIds = new Set<string>();
  teamsSnap.forEach((d) => existingIds.add(d.id));

  const hasCloudWorkspaceHistory =
    (Array.isArray(workspaceData.archivedSeasons) && workspaceData.archivedSeasons.length > 0) ||
    (Array.isArray(workspaceData.clubRoster) && workspaceData.clubRoster.length > 0) ||
    workspaceData.activeTeamId === '' ||
    Boolean(workspaceData.practiceMode);

  if (existingIds.size === 0 && isOwner && !hasCloudWorkspaceHistory) {
    const pushed = await pushStateToCloud(localState, {
      workspaceOwnerId,
      actorUid,
      isOwner: true,
      editorEmails,
      knownWorkspaceExists: true,
      knownCloudTeamIds: existingIds,
      lastSyncedWorkspaceSig: '',
      lastSyncedTeamSigs: new Map(),
      forceAll: true
    });
    return {
      mode: 'uploaded',
      editorEmails,
      ...pushed
    };
  }

  return {
    mode: 'loaded',
    workspaceExists: true,
    cloudTeamIds: existingIds,
    editorEmails,
    sanitizedState: sanitizeStateForCloud(localState),
    workspaceSig: '',
    teamSigs: new Map()
  };
}

export function subscribeToCloudWorkspace(
  workspaceOwnerId: string,
  actorUid: string,
  actorEmailLower: string,
  callbacks: {
    onState: (payload: {
      nextState: AppState;
      cloudTeamIds: Set<string>;
      editorEmails: string[];
      workspaceSig: string;
      teamSigs: Map<string, string>;
      fromLocalPendingWrite: boolean;
    }) => void;
    onAccessRevoked?: () => void;
    onError: (error: unknown) => void;
  }
): () => void {
  const isOwner = workspaceOwnerId === actorUid;
  const workspacePath = `users/${workspaceOwnerId}`;
  const teamsPath = `users/${workspaceOwnerId}/teams`;

  let latestWorkspace: CloudWorkspaceDoc | null = null;
  let latestTeams: CloudTeamDoc[] | null = null;
  let latestTeamIds = new Set<string>();

  const emitIfReady = (fromLocalPendingWrite: boolean) => {
    if (!latestWorkspace || !latestTeams) return;
    const regularTeams = latestTeams
      .filter((t) => t.id !== CLUB_PRACTICE_TEAM_ID)
      .sort((a, b) => a.order - b.order);
    const practiceDoc = latestTeams.find((t) => t.id === CLUB_PRACTICE_TEAM_ID);
    const workspaceArchivedSeasons = Array.isArray(latestWorkspace.archivedSeasons)
      ? latestWorkspace.archivedSeasons
      : [];
    const hasValidEmptyWorkspace =
      workspaceArchivedSeasons.length > 0 ||
      (Array.isArray(latestWorkspace.clubRoster) && latestWorkspace.clubRoster.length > 0) ||
      Boolean(practiceDoc) ||
      latestWorkspace.activeTeamId === '' ||
      Boolean(latestWorkspace.practiceMode);
    if (regularTeams.length === 0 && !hasValidEmptyWorkspace) return;
    const reconstructed = normalizeState({
      activeTeamId: latestWorkspace.activeTeamId,
      syncCode: latestWorkspace.syncCode,
      templates: latestWorkspace.templates,
      coachContacts: latestWorkspace.coachContacts || [],
      ...(Array.isArray(latestWorkspace.clubRoster) ? { clubRoster: latestWorkspace.clubRoster } : {}),
      ...(latestWorkspace.matchplayPreset ? { matchplayPreset: latestWorkspace.matchplayPreset } : {}),
      practiceMode: Boolean(latestWorkspace.practiceMode),
      ...(workspaceArchivedSeasons.length > 0 ? { archivedSeasons: workspaceArchivedSeasons } : {}),
      ...(practiceDoc ? { practiceSession: practiceDoc } : {}),
      teams: regularTeams
    });
    callbacks.onState({
      nextState: reconstructed,
      cloudTeamIds: new Set(latestTeamIds),
      editorEmails: latestWorkspace.editorEmails,
      workspaceSig: computeWorkspaceMetaSignature(reconstructed, isOwner),
      teamSigs: computeAllTeamSignatures(reconstructed.teams, reconstructed.practiceSession),
      fromLocalPendingWrite
    });
  };

  const unsubWorkspace = onSnapshot(
    doc(db, 'users', workspaceOwnerId),
    (snapshot) => {
      if (!snapshot.exists()) {
        if (!isOwner) callbacks.onAccessRevoked?.();
        return;
      }
      const data = snapshot.data() as Partial<CloudWorkspaceDoc>;
      const editorEmails = sanitizeEditorEmails(data.editorEmails);
      if (!isOwner && !editorEmails.includes(actorEmailLower)) {
        callbacks.onAccessRevoked?.();
        return;
      }
      latestWorkspace = {
        ownerId: data.ownerId || workspaceOwnerId,
        activeTeamId: data.activeTeamId || '',
        syncCode: data.syncCode || DEFAULT_SYNC_CODE,
        editorEmails,
        coachContacts: Array.isArray(data.coachContacts) ? data.coachContacts : [],
        practiceMode: Boolean(data.practiceMode),
        archivedSeasons: Array.isArray(data.archivedSeasons) ? data.archivedSeasons : [],
        templates: {
          availability: data.templates?.availability || DEFAULT_AVAILABILITY_TEMPLATE,
          followup: data.templates?.followup || DEFAULT_FOLLOWUP_TEMPLATE,
          lineup: data.templates?.lineup || DEFAULT_LINEUP_TEMPLATE
        }
      };
      emitIfReady(snapshot.metadata.hasPendingWrites);
    },
    (error) => {
      if (!isOwner) {
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
          callbacks.onAccessRevoked?.();
          return;
        }
      }
      try {
        handleFirestoreError(error, OperationType.GET, workspacePath);
      } catch (wrapped) {
        callbacks.onError(wrapped);
      }
    }
  );

  const teamsQuery = isOwner
    ? query(collection(db, 'users', workspaceOwnerId, 'teams'), where('ownerId', '==', workspaceOwnerId))
    : query(collection(db, 'users', workspaceOwnerId, 'teams'), where('editorEmails', 'array-contains', actorEmailLower));

  const unsubTeams = onSnapshot(
    teamsQuery,
    (snapshot) => {
      const nextTeams: CloudTeamDoc[] = [];
      const ids = new Set<string>();
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Partial<CloudTeamDoc>;
        ids.add(docSnap.id);
        nextTeams.push({
          id: docSnap.id,
          ownerId: d.ownerId || workspaceOwnerId,
          order: typeof d.order === 'number' ? d.order : nextTeams.length,
          editorEmails: sanitizeEditorEmails(d.editorEmails),
          name: d.name || 'My JTT Team',
          matchInfo: d.matchInfo || {
            date: '',
            opponent: '',
            location: '',
            homeAway: 'Home',
            checkInTime: '',
            doublesTime: '',
            singlesTime: '',
            locked: false
          },
          players: Array.isArray(d.players) ? d.players : [],
          courts: Array.isArray(d.courts) ? d.courts : [],
          history: Array.isArray(d.history) ? d.history : [],
          deletedHistory: Array.isArray(d.deletedHistory) ? d.deletedHistory : [],
          schedule: Array.isArray(d.schedule) ? d.schedule : [],
          ...(d.seasonStatus === 'offseason' || d.seasonStatus === 'practice'
            ? { seasonStatus: d.seasonStatus }
            : {}),
          ...(Array.isArray(d.archivedSeasons) && d.archivedSeasons.length > 0
            ? { archivedSeasons: d.archivedSeasons }
            : {}),
          ...(typeof d.rsvpPollId === 'string' && d.rsvpPollId ? { rsvpPollId: d.rsvpPollId } : {})
        });
      });
      latestTeams = nextTeams;
      latestTeamIds = ids;
      emitIfReady(snapshot.metadata.hasPendingWrites);
    },
    (error) => {
      if (!isOwner) {
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
          callbacks.onAccessRevoked?.();
          return;
        }
      }
      try {
        handleFirestoreError(error, OperationType.LIST, teamsPath);
      } catch (wrapped) {
        callbacks.onError(wrapped);
      }
    }
  );

  return () => {
    unsubWorkspace();
    unsubTeams();
  };
}

const INVITE_TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export const generateCoachInviteToken = (): string => {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('Secure random number generation is unavailable in this environment.');
  }
  const alphabetLen = INVITE_TOKEN_ALPHABET.length;
  const maxUnbiased = Math.floor(256 / alphabetLen) * alphabetLen;
  const buf = new Uint8Array(48);
  let suffix = '';
  while (suffix.length < 24) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && suffix.length < 24; i++) {
      if (buf[i] < maxUnbiased) {
        suffix += INVITE_TOKEN_ALPHABET[buf[i] % alphabetLen];
      }
    }
  }
  return `cinv_${suffix}`;
};

const parseCoachInviteDoc = (id: string, d: Record<string, unknown>): CoachInviteRecord => {
  const rawStatus = d.status;
  const status: CoachInviteStatus =
    rawStatus === 'accepted' || rawStatus === 'declined' || rawStatus === 'requested' || rawStatus === 'pending'
      ? rawStatus
      : 'pending';
  const inviteMode: CoachInviteMode = d.inviteMode === 'link' ? 'link' : 'email';
  const inviteeName =
    typeof d.inviteeName === 'string' && d.inviteeName.trim() ? d.inviteeName.trim() : undefined;
  const coachName =
    typeof d.coachName === 'string' && d.coachName.trim() ? d.coachName.trim() : undefined;
  const coachUid =
    typeof d.coachUid === 'string' && d.coachUid.trim() ? d.coachUid.trim() : undefined;
  const rawRespondedAt = d.respondedAt as { toMillis?: () => number } | undefined;
  const respondedAtMs =
    rawRespondedAt && typeof rawRespondedAt.toMillis === 'function'
      ? rawRespondedAt.toMillis()
      : undefined;

  return {
    id,
    workspaceOwnerId: typeof d.workspaceOwnerId === 'string' ? d.workspaceOwnerId : '',
    ownerName: typeof d.ownerName === 'string' && d.ownerName ? d.ownerName : 'Coach',
    coachEmail: normalizeEmail(d.coachEmail),
    inviteMode,
    ...(inviteeName ? { inviteeName } : {}),
    status,
    ...(coachName ? { coachName } : {}),
    ...(coachUid ? { coachUid } : {}),
    ...(respondedAtMs ? { respondedAtMs } : {})
  };
};

export function subscribeToCoachInvites(
  userUid: string,
  userEmailLower: string,
  callbacks: {
    onOutgoing: (invites: CoachInviteRecord[]) => void;
    onIncoming: (invites: CoachInviteRecord[]) => void;
    onError: (error: unknown) => void;
  }
): () => void {
  const outgoingQuery = query(collection(db, 'coachInvites'), where('workspaceOwnerId', '==', userUid));
  const incomingQuery = query(collection(db, 'coachInvites'), where('coachEmail', '==', userEmailLower));

  const mapSnap = (snapshot: { forEach: (cb: (docSnap: { id: string; data: () => Record<string, unknown> }) => void) => void }) => {
    const list: CoachInviteRecord[] = [];
    snapshot.forEach((docSnap) => {
      list.push(parseCoachInviteDoc(docSnap.id, docSnap.data()));
    });
    return list;
  };

  const unsubOut = onSnapshot(
    outgoingQuery,
    (snapshot) => {
      callbacks.onOutgoing(mapSnap(snapshot));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'coachInvites');
      } catch (wrapped) {
        callbacks.onError(wrapped);
      }
    }
  );

  const unsubIn = onSnapshot(
    incomingQuery,
    (snapshot) => {
      callbacks.onIncoming(mapSnap(snapshot));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'coachInvites');
      } catch (wrapped) {
        callbacks.onError(wrapped);
      }
    }
  );

  return () => {
    unsubOut();
    unsubIn();
  };
}

export async function createLinkCoCoachInvite(params: {
  ownerUid: string;
  ownerName: string;
  inviteeName: string;
  currentEditorEmails: string[];
}): Promise<CoachInviteRecord> {
  const cleanName = clampStr(params.inviteeName.trim(), 80);
  if (!cleanName) {
    throw new Error("Enter your co-coach's name.");
  }
  const currentClean = sanitizeEditorEmails(params.currentEditorEmails);
  if (currentClean.length >= MAX_EDITOR_EMAILS) {
    throw new Error(`You can share with up to ${MAX_EDITOR_EMAILS} co-coaches.`);
  }
  const ownerName = clampStr(params.ownerName.trim() || 'Coach', 120) || 'Coach';
  const inviteId = generateCoachInviteToken();
  const inviteRef = doc(db, 'coachInvites', inviteId);

  try {
    await setDoc(inviteRef, {
      id: inviteId,
      workspaceOwnerId: params.ownerUid,
      ownerName,
      coachEmail: '',
      inviteMode: 'link',
      inviteeName: cleanName,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `coachInvites/${inviteId}`);
  }

  return {
    id: inviteId,
    workspaceOwnerId: params.ownerUid,
    ownerName,
    coachEmail: '',
    inviteMode: 'link',
    inviteeName: cleanName,
    status: 'pending'
  };
}

export async function fetchCoachInviteById(inviteId: string): Promise<CoachInviteRecord | null> {
  const trimmed = inviteId.trim();
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(trimmed)) return null;
  try {
    const snap = await getDoc(doc(db, 'coachInvites', trimmed));
    if (!snap.exists()) return null;
    return parseCoachInviteDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function claimCoachInviteLink(params: {
  inviteId: string;
  coachUid: string;
  coachEmailLower: string;
  coachName: string;
}): Promise<void> {
  const emailLower = normalizeEmail(params.coachEmailLower);
  if (!isValidCoachEmail(emailLower)) {
    throw new Error('Sign in with a verified Google account to request access.');
  }
  const inviteRef = doc(db, 'coachInvites', params.inviteId);
  try {
    await updateDoc(inviteRef, {
      status: 'requested',
      coachEmail: emailLower,
      coachName: clampStr(params.coachName.trim() || emailLower, 120),
      coachUid: params.coachUid,
      respondedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `coachInvites/${params.inviteId}`);
  }
}

export async function approveCoCoachRequest(params: {
  ownerUid: string;
  inviteId: string;
  coachEmailLower: string;
  currentEditorEmails: string[];
}): Promise<string[]> {
  const coachEmail = normalizeEmail(params.coachEmailLower);
  if (!isValidCoachEmail(coachEmail)) {
    throw new Error('This request is missing a valid Google email.');
  }
  const currentClean = sanitizeEditorEmails(params.currentEditorEmails);
  if (!currentClean.includes(coachEmail) && currentClean.length >= MAX_EDITOR_EMAILS) {
    throw new Error(`You can share with up to ${MAX_EDITOR_EMAILS} co-coaches.`);
  }
  const nextEditors = currentClean.includes(coachEmail)
    ? currentClean
    : [...currentClean, coachEmail];

  const teamsQuery = query(
    collection(db, 'users', params.ownerUid, 'teams'),
    where('ownerId', '==', params.ownerUid)
  );
  let teamsSnap;
  try {
    teamsSnap = await getDocs(teamsQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${params.ownerUid}/teams`);
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', params.ownerUid), {
    editorEmails: nextEditors,
    updatedByUid: params.ownerUid,
    updatedAt: serverTimestamp()
  });

  teamsSnap.forEach((teamDoc) => {
    batch.update(doc(db, 'users', params.ownerUid, 'teams', teamDoc.id), {
      editorEmails: nextEditors,
      updatedByUid: params.ownerUid,
      updatedAt: serverTimestamp()
    });
  });

  batch.update(doc(db, 'coachInvites', params.inviteId), {
    status: 'accepted',
    updatedAt: serverTimestamp()
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `coachInvites/${params.inviteId}`);
  }

  return nextEditors;
}

export async function declineCoCoachRequest(params: {
  inviteId: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'coachInvites', params.inviteId), {
      status: 'declined',
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `coachInvites/${params.inviteId}`);
  }
}

const buildInviteId = (ownerUid: string, coachEmailLower: string): string => {
  let hash = 0;
  for (let i = 0; i < coachEmailLower.length; i++) {
    hash = (hash * 31 + coachEmailLower.charCodeAt(i)) >>> 0;
  }
  const cleanOwner = sanitizeFirestoreId(ownerUid, 'usr').slice(0, 48);
  return `inv_${cleanOwner}_${hash.toString(36)}`;
};

export async function inviteCoCoach(params: {
  ownerUid: string;
  ownerName: string;
  ownerEmailLower: string;
  rawCoachEmail: string;
  currentEditorEmails: string[];
}): Promise<{ editorEmails: string[]; invite: CoachInviteRecord; wasResent: boolean }> {
  const coachEmail = normalizeEmail(params.rawCoachEmail);
  if (!isValidCoachEmail(coachEmail)) {
    throw new Error('Enter a valid Google email address.');
  }
  if (coachEmail === params.ownerEmailLower) {
    throw new Error('You already own this workspace.');
  }

  const currentClean = sanitizeEditorEmails(params.currentEditorEmails);
  const ownerName = clampStr(params.ownerName.trim() || params.ownerEmailLower, 120) || 'Coach';
  const inviteId = buildInviteId(params.ownerUid, coachEmail);
  const inviteRef = doc(db, 'coachInvites', inviteId);

  let existingInviteExists = false;
  let existingStatus: CoachInviteStatus | null = null;
  try {
    const existingSnap = await getDoc(inviteRef);
    if (existingSnap.exists()) {
      existingInviteExists = true;
      const raw = existingSnap.data()?.status;
      existingStatus =
        raw === 'accepted' || raw === 'declined' || raw === 'requested' || raw === 'pending'
          ? raw
          : 'pending';
    }
  } catch {
    // Doc may not exist yet or unreadable — proceed to create
  }

  if (currentClean.includes(coachEmail)) {
    if (existingInviteExists && existingStatus === 'accepted') {
      throw new Error('That coach has already joined your workspace.');
    }
    if (existingInviteExists && existingStatus === 'pending') {
      throw new Error('An invite is already pending for that email — tap Share to resend.');
    }
  } else if (currentClean.length >= MAX_EDITOR_EMAILS) {
    throw new Error(`You can share with up to ${MAX_EDITOR_EMAILS} co-coaches.`);
  }

  const nextEditors = currentClean.includes(coachEmail)
    ? currentClean
    : [...currentClean, coachEmail];

  const teamsQuery = query(
    collection(db, 'users', params.ownerUid, 'teams'),
    where('ownerId', '==', params.ownerUid)
  );
  let teamsSnap;
  try {
    teamsSnap = await getDocs(teamsQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${params.ownerUid}/teams`);
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', params.ownerUid), {
    editorEmails: nextEditors,
    updatedByUid: params.ownerUid,
    updatedAt: serverTimestamp()
  });

  teamsSnap.forEach((teamDoc) => {
    batch.update(doc(db, 'users', params.ownerUid, 'teams', teamDoc.id), {
      editorEmails: nextEditors,
      updatedByUid: params.ownerUid,
      updatedAt: serverTimestamp()
    });
  });

  if (existingInviteExists) {
    batch.update(inviteRef, {
      status: 'pending',
      ownerName,
      updatedAt: serverTimestamp()
    });
  } else {
    batch.set(inviteRef, {
      id: inviteId,
      workspaceOwnerId: params.ownerUid,
      ownerName,
      coachEmail,
      inviteMode: 'email',
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `coachInvites/${inviteId}`);
  }

  return {
    editorEmails: nextEditors,
    invite: {
      id: inviteId,
      workspaceOwnerId: params.ownerUid,
      ownerName,
      coachEmail,
      inviteMode: 'email',
      status: 'pending'
    },
    wasResent: existingInviteExists
  };
}

export async function resendCoCoachInvite(params: {
  ownerUid: string;
  ownerName: string;
  inviteId: string;
  coachEmailLower: string;
  currentEditorEmails: string[];
}): Promise<string[]> {
  const coachEmail = normalizeEmail(params.coachEmailLower);
  const currentClean = sanitizeEditorEmails(params.currentEditorEmails);
  if (!currentClean.includes(coachEmail) && currentClean.length >= MAX_EDITOR_EMAILS) {
    throw new Error(`You can share with up to ${MAX_EDITOR_EMAILS} co-coaches.`);
  }
  const nextEditors = currentClean.includes(coachEmail)
    ? currentClean
    : [...currentClean, coachEmail];
  const ownerName = clampStr(params.ownerName.trim() || 'Coach', 120) || 'Coach';

  const teamsQuery = query(
    collection(db, 'users', params.ownerUid, 'teams'),
    where('ownerId', '==', params.ownerUid)
  );
  let teamsSnap;
  try {
    teamsSnap = await getDocs(teamsQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${params.ownerUid}/teams`);
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', params.ownerUid), {
    editorEmails: nextEditors,
    updatedByUid: params.ownerUid,
    updatedAt: serverTimestamp()
  });

  teamsSnap.forEach((teamDoc) => {
    batch.update(doc(db, 'users', params.ownerUid, 'teams', teamDoc.id), {
      editorEmails: nextEditors,
      updatedByUid: params.ownerUid,
      updatedAt: serverTimestamp()
    });
  });

  batch.update(doc(db, 'coachInvites', params.inviteId), {
    status: 'pending',
    ownerName,
    updatedAt: serverTimestamp()
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `coachInvites/${params.inviteId}`);
  }

  return nextEditors;
}

export async function respondToCoachInvite(params: {
  inviteId: string;
  decision: 'accepted' | 'declined';
  coachUid: string;
  coachName: string;
}): Promise<void> {
  const inviteRef = doc(db, 'coachInvites', params.inviteId);
  try {
    await updateDoc(inviteRef, {
      status: params.decision,
      coachName: clampStr(params.coachName.trim(), 120),
      coachUid: params.coachUid,
      respondedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `coachInvites/${params.inviteId}`);
  }
}

export async function removeCoCoach(params: {
  ownerUid: string;
  inviteId: string;
  coachEmailLower: string;
  currentEditorEmails: string[];
}): Promise<string[]> {
  const currentClean = sanitizeEditorEmails(params.currentEditorEmails);
  const targetEmail = normalizeEmail(params.coachEmailLower);

  // Unclaimed link invite (or email not in editorEmails): simply delete the invite doc
  if (!targetEmail || !currentClean.includes(targetEmail)) {
    try {
      await deleteDoc(doc(db, 'coachInvites', params.inviteId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `coachInvites/${params.inviteId}`);
    }
    return currentClean;
  }

  const nextEditors = currentClean.filter((e) => e !== targetEmail);

  const teamsQuery = query(collection(db, 'users', params.ownerUid, 'teams'), where('ownerId', '==', params.ownerUid));
  let teamsSnap;
  try {
    teamsSnap = await getDocs(teamsQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${params.ownerUid}/teams`);
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', params.ownerUid), {
    editorEmails: nextEditors,
    updatedByUid: params.ownerUid,
    updatedAt: serverTimestamp()
  });

  teamsSnap.forEach((teamDoc) => {
    batch.update(doc(db, 'users', params.ownerUid, 'teams', teamDoc.id), {
      editorEmails: nextEditors,
      updatedByUid: params.ownerUid,
      updatedAt: serverTimestamp()
    });
  });

  batch.delete(doc(db, 'coachInvites', params.inviteId));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `coachInvites/${params.inviteId}`);
  }

  return nextEditors;
}

export async function leaveSharedWorkspaceInvite(params: {
  inviteId: string;
  coachUid: string;
  coachName: string;
}): Promise<void> {
  try {
    await respondToCoachInvite({
      inviteId: params.inviteId,
      decision: 'declined',
      coachUid: params.coachUid,
      coachName: params.coachName
    });
  } catch {
    // Fallback to deleting if legacy/missing doc cannot be updated
    try {
      await deleteDoc(doc(db, 'coachInvites', params.inviteId));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `coachInvites/${params.inviteId}`);
    }
  }
}

export function subscribeToAppAccessMode(
  onMode: (mode: AppAccessMode) => void,
  onError?: (error: unknown) => void
): () => void {
  const accessRef = doc(db, 'appSettings', 'access');
  return onSnapshot(
    accessRef,
    (snap) => {
      if (!snap.exists()) {
        onMode('private');
        return;
      }
      const raw = snap.data()?.mode;
      onMode(raw === 'open' ? 'open' : 'private');
    },
    (error) => {
      onError?.(error);
    }
  );
}

export async function updateAppAccessMode(params: {
  mode: AppAccessMode;
  actorUid: string;
}): Promise<AppAccessMode> {
  const mode: AppAccessMode = params.mode === 'open' ? 'open' : 'private';
  const accessRef = doc(db, 'appSettings', 'access');

  let exists = false;
  try {
    const snap = await getDoc(accessRef);
    exists = snap.exists();
  } catch {
    exists = false;
  }

  try {
    if (exists) {
      await updateDoc(accessRef, {
        mode,
        updatedByUid: params.actorUid,
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(accessRef, {
        id: 'access',
        mode,
        updatedByUid: params.actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, 'appSettings/access');
  }

  return mode;
}


