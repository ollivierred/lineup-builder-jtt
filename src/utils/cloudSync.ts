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
  DEFAULT_SYNC_CODE
} from '../constants';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type { AppState, CoachContact, Court, DeletedMatchEntry, MatchHistoryEntry, Player, ScheduledMatch, Team, Templates } from '../types';
import { MAX_DELETED_HISTORY, MAX_SCHEDULE, formatStandardPhone, normalizeState, pruneDeletedHistory, sanitizeFirestoreId } from './storage';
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
  editorEmails: string[];
}

export interface CloudTeamDoc extends Team {
  ownerId: string;
  order: number;
  editorEmails: string[];
}

export interface CoachInviteRecord {
  id: string;
  workspaceOwnerId: string;
  ownerName: string;
  coachEmail: string;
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
    ...(rsvpUpdatedAtMs ? { rsvpUpdatedAtMs } : {})
  };
};

const sanitizeCourt = (c: Court): Court => ({
  id: sanitizeFirestoreId(c.id, 'crt'),
  type: c.type === 'Singles' || c.type === 'Mixed' ? c.type : 'Doubles',
  label: clampStr(c.label, 64) || 'Doubles #1',
  timeSlot: c.timeSlot === '2nd Hr' ? '2nd Hr' : '1st Hr',
  slots: (Array.isArray(c.slots) ? c.slots : []).slice(0, 4).map((s) => clampStr(s, MAX_ID_LEN)),
  oppNames: (Array.isArray(c.oppNames) ? c.oppNames : []).slice(0, 4).map((n) => clampStr(n, 100)),
  ourScore: clampStr(c.ourScore, 8),
  oppScore: clampStr(c.oppScore, 8),
  ourTb: clampStr(c.ourTb, 8),
  oppTb: clampStr(c.oppTb, 8),
  showTb: Boolean(c.showTb || c.ourTb || c.oppTb),
  ...(c.isDefaulted ? { isDefaulted: true } : {})
});

const sanitizeHistory = (h: MatchHistoryEntry): MatchHistoryEntry => ({
  id: sanitizeFirestoreId(h.id, 'match'),
  date: clampStr(h.date, 64),
  opponent: clampStr(h.opponent, 120),
  homeAway: h.homeAway === 'Away' ? 'Away' : 'Home',
  result: h.result === 'W' || h.result === 'L' || h.result === 'T' ? h.result : '',
  scoreSummary: clampStr(h.scoreSummary, 32),
  entries: (Array.isArray(h.entries) ? h.entries : []).slice(0, 60).map((e) => ({
    playerId: clampStr(e.playerId, MAX_ID_LEN),
    format: clampStr(e.format, 32) || 'Doubles',
    ...(typeof e.court === 'string' && e.court ? { court: clampStr(e.court, 64) } : {})
  })),
  ...(Array.isArray(h.availablePlayerIds)
    ? { availablePlayerIds: h.availablePlayerIds.slice(0, MAX_PLAYERS).map((id) => clampStr(id, MAX_ID_LEN)) }
    : {})
});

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

export const sanitizeStateForCloud = (state: AppState): AppState => {
  const normalized = normalizeState(state);
  const idMap = new Map<string, string>();
  const teams: Team[] = normalized.teams.slice(0, 100).map((t) => {
    const cleanId = sanitizeFirestoreId(t.id, 'team');
    idMap.set(t.id, cleanId);
    return {
      id: cleanId,
      name: clampStr(t.name.trim(), MAX_TEAM_NAME) || 'My JTT Team',
      matchInfo: {
        date: clampStr(t.matchInfo.date, 64),
        opponent: clampStr(t.matchInfo.opponent, 120),
        location: clampStr(t.matchInfo.location, 160),
        homeAway: t.matchInfo.homeAway === 'Away' ? 'Away' : 'Home',
        checkInTime: clampStr(t.matchInfo.checkInTime, 40),
        doublesTime: clampStr(t.matchInfo.doublesTime, 40),
        singlesTime: clampStr(t.matchInfo.singlesTime, 40),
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
        : {})
    };
  });

  const mappedActiveId = idMap.get(normalized.activeTeamId);
  const activeTeamId =
    mappedActiveId && teams.some((t) => t.id === mappedActiveId) ? mappedActiveId : teams[0].id;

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

  return {
    teams,
    activeTeamId,
    syncCode: clampStr(normalized.syncCode || DEFAULT_SYNC_CODE, MAX_ID_LEN),
    templates: {
      availability: clampStr(normalized.templates.availability || DEFAULT_AVAILABILITY_TEMPLATE, MAX_TEMPLATE_LEN),
      followup: clampStr(normalized.templates.followup || DEFAULT_FOLLOWUP_TEMPLATE, MAX_TEMPLATE_LEN),
      lineup: clampStr(normalized.templates.lineup || DEFAULT_LINEUP_TEMPLATE, MAX_TEMPLATE_LEN)
    },
    coachContacts: sanitizeCoachContacts(normalized.coachContacts)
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
        editorEmails: cleanEditors,
        updatedByUid: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      workspaceExists = true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, workspacePath);
    }
  } else if (forceAll || nextWorkspaceSig !== options.lastSyncedWorkspaceSig) {
    try {
      if (isOwner) {
        await updateDoc(workspaceRef, {
          activeTeamId: clean.activeTeamId,
          syncCode: clean.syncCode,
          templates: clean.templates,
          coachContacts: clean.coachContacts || [],
          editorEmails: cleanEditors,
          updatedByUid: actorUid,
          updatedAt: serverTimestamp()
        });
      } else {
        await updateDoc(workspaceRef, {
          templates: clean.templates,
          coachContacts: clean.coachContacts || [],
          updatedByUid: actorUid,
          updatedAt: serverTimestamp()
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, workspacePath);
    }
  }

  const nextCloudIds = new Set<string>();
  const nextTeamSigs = new Map<string, string>(options.lastSyncedTeamSigs);

  for (let idx = 0; idx < clean.teams.length; idx++) {
    const team = clean.teams[idx];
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
              editorEmails: cleanEditors,
              updatedByUid: actorUid,
              updatedAt: serverTimestamp()
            });
          } else {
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
              updatedByUid: actorUid,
              updatedAt: serverTimestamp()
            });
          }
          nextTeamSigs.set(team.id, teamSig);
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, teamPath);
        }
      }
    } else {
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

  if (existingIds.size === 0 && isOwner) {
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
    if (!latestWorkspace || !latestTeams || latestTeams.length === 0) return;
    const orderedTeams = [...latestTeams].sort((a, b) => a.order - b.order);
    const reconstructed = normalizeState({
      activeTeamId: latestWorkspace.activeTeamId,
      syncCode: latestWorkspace.syncCode,
      templates: latestWorkspace.templates,
      coachContacts: latestWorkspace.coachContacts || [],
      teams: orderedTeams
    });
    callbacks.onState({
      nextState: reconstructed,
      cloudTeamIds: new Set(latestTeamIds),
      editorEmails: latestWorkspace.editorEmails,
      workspaceSig: computeWorkspaceMetaSignature(reconstructed, isOwner),
      teamSigs: computeAllTeamSignatures(reconstructed.teams),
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
      const d = docSnap.data();
      list.push({
        id: docSnap.id,
        workspaceOwnerId: typeof d.workspaceOwnerId === 'string' ? d.workspaceOwnerId : '',
        ownerName: typeof d.ownerName === 'string' && d.ownerName ? d.ownerName : 'Coach',
        coachEmail: normalizeEmail(d.coachEmail)
      });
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
}): Promise<string[]> {
  const coachEmail = normalizeEmail(params.rawCoachEmail);
  if (!isValidCoachEmail(coachEmail)) {
    throw new Error('Enter a valid Google email address.');
  }
  if (coachEmail === params.ownerEmailLower) {
    throw new Error('You already own this workspace.');
  }
  const currentClean = sanitizeEditorEmails(params.currentEditorEmails);
  if (currentClean.includes(coachEmail)) {
    throw new Error('That coach already has access.');
  }
  if (currentClean.length >= MAX_EDITOR_EMAILS) {
    throw new Error(`You can share with up to ${MAX_EDITOR_EMAILS} co-coaches.`);
  }

  const nextEditors = [...currentClean, coachEmail];
  const ownerName = clampStr(params.ownerName.trim() || params.ownerEmailLower, 120) || 'Coach';
  const inviteId = buildInviteId(params.ownerUid, coachEmail);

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

  batch.set(doc(db, 'coachInvites', inviteId), {
    id: inviteId,
    workspaceOwnerId: params.ownerUid,
    ownerName,
    coachEmail,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `coachInvites/${inviteId}`);
  }

  return nextEditors;
}

export async function removeCoCoach(params: {
  ownerUid: string;
  inviteId: string;
  coachEmailLower: string;
  currentEditorEmails: string[];
}): Promise<string[]> {
  const targetEmail = normalizeEmail(params.coachEmailLower);
  const nextEditors = sanitizeEditorEmails(params.currentEditorEmails).filter((e) => e !== targetEmail);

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

export async function leaveSharedWorkspaceInvite(inviteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coachInvites', inviteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `coachInvites/${inviteId}`);
  }
}
