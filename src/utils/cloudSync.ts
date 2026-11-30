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
  where
} from 'firebase/firestore';
import {
  DEFAULT_AVAILABILITY_TEMPLATE,
  DEFAULT_FOLLOWUP_TEMPLATE,
  DEFAULT_LINEUP_TEMPLATE,
  DEFAULT_SYNC_CODE
} from '../constants';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type { AppState, Court, MatchHistoryEntry, Player, Team, Templates } from '../types';
import { normalizeState, sanitizeFirestoreId } from './storage';

const MAX_ID_LEN = 128;
const MAX_TEAM_NAME = 120;
const MAX_TEMPLATE_LEN = 5000;
const MAX_PLAYERS = 100;
const MAX_COURTS = 30;
const MAX_HISTORY = 200;

const clampStr = (val: unknown, maxLen: number): string => {
  if (typeof val !== 'string') return '';
  return val.slice(0, maxLen);
};

export interface CloudWorkspaceDoc {
  ownerId: string;
  activeTeamId: string;
  syncCode: string;
  templates: Templates;
}

export interface CloudTeamDoc extends Team {
  ownerId: string;
  order: number;
}

export const computeStateSignature = (state: AppState): string =>
  JSON.stringify({
    activeTeamId: state.activeTeamId,
    syncCode: state.syncCode,
    templates: state.templates,
    teams: state.teams.map((t) => ({
      id: t.id,
      name: t.name,
      matchInfo: t.matchInfo,
      players: t.players,
      courts: t.courts,
      history: t.history
    }))
  });

const sanitizePlayer = (p: Player): Player => ({
  id: sanitizeFirestoreId(p.id, 'p'),
  name: clampStr(p.name, 100) || 'Player',
  gender: clampStr(p.gender, 16),
  status: p.status === 'in' || p.status === 'out' || p.status === 'pending' ? p.status : 'pending',
  available: p.status === 'in'
});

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
  showTb: Boolean(c.showTb || c.ourTb || c.oppTb)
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
        singlesTime: clampStr(t.matchInfo.singlesTime, 40)
      },
      players: t.players.slice(0, MAX_PLAYERS).map(sanitizePlayer),
      courts: t.courts.slice(0, MAX_COURTS).map(sanitizeCourt),
      history: t.history.slice(0, MAX_HISTORY).map(sanitizeHistory)
    };
  });

  const mappedActiveId = idMap.get(normalized.activeTeamId);
  const activeTeamId =
    mappedActiveId && teams.some((t) => t.id === mappedActiveId) ? mappedActiveId : teams[0].id;

  return {
    teams,
    activeTeamId,
    syncCode: clampStr(normalized.syncCode || DEFAULT_SYNC_CODE, MAX_ID_LEN),
    templates: {
      availability: clampStr(normalized.templates.availability || DEFAULT_AVAILABILITY_TEMPLATE, MAX_TEMPLATE_LEN),
      followup: clampStr(normalized.templates.followup || DEFAULT_FOLLOWUP_TEMPLATE, MAX_TEMPLATE_LEN),
      lineup: clampStr(normalized.templates.lineup || DEFAULT_LINEUP_TEMPLATE, MAX_TEMPLATE_LEN)
    }
  };
};

export interface PushCloudResult {
  workspaceExists: boolean;
  cloudTeamIds: Set<string>;
  sanitizedState: AppState;
}

export async function pushStateToCloud(
  userId: string,
  state: AppState,
  knownWorkspaceExists: boolean,
  knownCloudTeamIds: Set<string>
): Promise<PushCloudResult> {
  const clean = sanitizeStateForCloud(state);
  const workspacePath = `users/${userId}`;
  const workspaceRef = doc(db, 'users', userId);

  let workspaceExists = knownWorkspaceExists;
  if (!workspaceExists) {
    try {
      const existingSnap = await getDoc(workspaceRef);
      workspaceExists = existingSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, workspacePath);
    }
  }

  if (workspaceExists) {
    try {
      await updateDoc(workspaceRef, {
        activeTeamId: clean.activeTeamId,
        syncCode: clean.syncCode,
        templates: clean.templates,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, workspacePath);
    }
  } else {
    try {
      await setDoc(workspaceRef, {
        ownerId: userId,
        activeTeamId: clean.activeTeamId,
        syncCode: clean.syncCode,
        templates: clean.templates,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      workspaceExists = true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, workspacePath);
    }
  }

  const nextCloudIds = new Set<string>();

  for (let idx = 0; idx < clean.teams.length; idx++) {
    const team = clean.teams[idx];
    const teamPath = `users/${userId}/teams/${team.id}`;
    const teamRef = doc(db, 'users', userId, 'teams', team.id);
    nextCloudIds.add(team.id);

    if (knownCloudTeamIds.has(team.id)) {
      try {
        await updateDoc(teamRef, {
          name: team.name,
          order: idx,
          matchInfo: team.matchInfo,
          players: team.players,
          courts: team.courts,
          history: team.history,
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, teamPath);
      }
    } else {
      try {
        await setDoc(teamRef, {
          id: team.id,
          ownerId: userId,
          name: team.name,
          order: idx,
          matchInfo: team.matchInfo,
          players: team.players,
          courts: team.courts,
          history: team.history,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, teamPath);
      }
    }
  }

  for (const oldId of knownCloudTeamIds) {
    if (!nextCloudIds.has(oldId)) {
      const oldPath = `users/${userId}/teams/${oldId}`;
      try {
        await deleteDoc(doc(db, 'users', userId, 'teams', oldId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, oldPath);
      }
    }
  }

  return {
    workspaceExists,
    cloudTeamIds: nextCloudIds,
    sanitizedState: clean
  };
}

export async function bootstrapCloudWorkspace(
  userId: string,
  localState: AppState
): Promise<{
  mode: 'uploaded' | 'loaded';
  workspaceExists: boolean;
  cloudTeamIds: Set<string>;
  sanitizedState: AppState;
}> {
  const workspacePath = `users/${userId}`;
  const workspaceRef = doc(db, 'users', userId);
  let snap;
  try {
    snap = await getDoc(workspaceRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, workspacePath);
  }

  if (!snap.exists()) {
    const pushed = await pushStateToCloud(userId, localState, false, new Set());
    return {
      mode: 'uploaded',
      ...pushed
    };
  }

  const teamsPath = `users/${userId}/teams`;
  const teamsQuery = query(collection(db, 'users', userId, 'teams'), where('ownerId', '==', userId));
  let teamsSnap;
  try {
    teamsSnap = await getDocs(teamsQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, teamsPath);
  }

  const existingIds = new Set<string>();
  teamsSnap.forEach((d) => existingIds.add(d.id));

  if (existingIds.size === 0) {
    const pushed = await pushStateToCloud(userId, localState, true, existingIds);
    return {
      mode: 'uploaded',
      ...pushed
    };
  }

  return {
    mode: 'loaded',
    workspaceExists: true,
    cloudTeamIds: existingIds,
    sanitizedState: sanitizeStateForCloud(localState)
  };
}

export function subscribeToCloudWorkspace(
  userId: string,
  callbacks: {
    onState: (nextState: AppState, cloudTeamIds: Set<string>, fromLocalPendingWrite: boolean) => void;
    onError: (error: unknown) => void;
  }
): () => void {
  const workspacePath = `users/${userId}`;
  const teamsPath = `users/${userId}/teams`;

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
      teams: orderedTeams
    });
    callbacks.onState(reconstructed, new Set(latestTeamIds), fromLocalPendingWrite);
  };

  const unsubWorkspace = onSnapshot(
    doc(db, 'users', userId),
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data() as Partial<CloudWorkspaceDoc>;
      latestWorkspace = {
        ownerId: data.ownerId || userId,
        activeTeamId: data.activeTeamId || '',
        syncCode: data.syncCode || DEFAULT_SYNC_CODE,
        templates: {
          availability: data.templates?.availability || DEFAULT_AVAILABILITY_TEMPLATE,
          followup: data.templates?.followup || DEFAULT_FOLLOWUP_TEMPLATE,
          lineup: data.templates?.lineup || DEFAULT_LINEUP_TEMPLATE
        }
      };
      emitIfReady(snapshot.metadata.hasPendingWrites);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, workspacePath);
      } catch (wrapped) {
        callbacks.onError(wrapped);
      }
    }
  );

  const teamsQuery = query(collection(db, 'users', userId, 'teams'), where('ownerId', '==', userId));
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
          ownerId: d.ownerId || userId,
          order: typeof d.order === 'number' ? d.order : nextTeams.length,
          name: d.name || 'My JTT Team',
          matchInfo: d.matchInfo || {
            date: '',
            opponent: '',
            location: '',
            homeAway: 'Home',
            checkInTime: '',
            doublesTime: '',
            singlesTime: ''
          },
          players: Array.isArray(d.players) ? d.players : [],
          courts: Array.isArray(d.courts) ? d.courts : [],
          history: Array.isArray(d.history) ? d.history : []
        });
      });
      latestTeams = nextTeams;
      latestTeamIds = ids;
      emitIfReady(snapshot.metadata.hasPendingWrites);
    },
    (error) => {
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
