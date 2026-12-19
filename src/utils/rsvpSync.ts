import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type {
  AvailabilityWindow,
  GuestRsvpResponse,
  Player,
  PlayerStatus,
  RsvpPoll,
  RsvpPollPlayer,
  RsvpResponse,
  Team
} from '../types';
import {
  formatPhoneInput,
  getPlayerPhones,
  normalizePlayerPhones,
  phoneDedupeKey
} from './householdContacts';
import { normalizeMatchText } from './matchHistory';
import { buildRsvpActivityItem, type RsvpActivityItem } from './notifications';
import { sanitizeFirestoreId } from './storage';

const POLL_TOKEN_RE = /^[a-zA-Z0-9_\-]{16,64}$/;
const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const MAX_NOTE_LEN = 120;
const MAX_GUEST_NAME_PART_LEN = 50;
const RECEIPT_PREFIX = 'jtt_rsvp_receipt_v1:';
const GUEST_RECEIPT_PREFIX = 'jtt_guest_rsvp_receipt_v1:';

const clampStr = (val: unknown, max: number): string => {
  if (typeof val !== 'string') return '';
  return val.length > max ? val.slice(0, max) : val;
};

export const isValidRsvpPollToken = (val: unknown): val is string =>
  typeof val === 'string' && POLL_TOKEN_RE.test(val);

export const generateRsvpPollToken = (): string => {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('Secure random number generation is unavailable in this environment.');
  }
  const alphabetLen = TOKEN_ALPHABET.length;
  const maxUnbiased = Math.floor(256 / alphabetLen) * alphabetLen;
  const buf = new Uint8Array(32);
  let token = '';
  while (token.length < 16) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && token.length < 16; i++) {
      if (buf[i] < maxUnbiased) {
        token += TOKEN_ALPHABET[buf[i] % alphabetLen];
      }
    }
  }
  return token;
};

export const buildAppRootUrl = (baseHref?: string): string => {
  const rawBase = baseHref ?? (typeof window !== 'undefined' ? window.location.href : '');
  if (!rawBase) return '';
  try {
    const url = new URL(rawBase);
    url.search = '';
    url.hash = '';
    let path = url.pathname || '/';
    if (path.endsWith('/index.html')) {
      path = path.slice(0, -'index.html'.length);
    }
    if (/\/rsvp\/?$/.test(path)) {
      path = path.replace(/\/rsvp\/?$/, '/');
    }
    if (!path.endsWith('/')) {
      path = `${path}/`;
    }
    url.pathname = path;
    return url.toString();
  } catch {
    return '';
  }
};

export const buildCoachInviteUrl = (inviteId?: string, baseHref?: string): string => {
  const appRoot = buildAppRootUrl(baseHref);
  const cleanId = (inviteId || '').trim();
  if (!appRoot) return cleanId ? `?coachInvite=${encodeURIComponent(cleanId)}` : '';
  if (!cleanId || !/^[a-zA-Z0-9_\-]{1,128}$/.test(cleanId)) return appRoot;
  return `${appRoot}?coachInvite=${encodeURIComponent(cleanId)}`;
};

export const extractCoachInviteIdFromUrl = (href?: string): string | null => {
  const raw = href ?? (typeof window !== 'undefined' ? window.location.href : '');
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const val = (url.searchParams.get('coachInvite') || '').trim();
    if (!val || !/^[a-zA-Z0-9_\-]{1,128}$/.test(val)) return null;
    return val;
  } catch {
    return null;
  }
};

export const buildRsvpUrl = (
  pollId: string,
  playerIdOrIds?: string | string[],
  baseHref?: string
): string => {
  if (!isValidRsvpPollToken(pollId)) return '';
  const rawList = Array.isArray(playerIdOrIds)
    ? playerIdOrIds
    : playerIdOrIds
      ? [playerIdOrIds]
      : [];
  const cleanIds: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawList) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    const clean = sanitizeFirestoreId(trimmed, 'p');
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    cleanIds.push(clean);
  }
  const playerParam = cleanIds.map((id) => encodeURIComponent(id)).join(',');
  const queryStr = playerParam
    ? `r=${encodeURIComponent(pollId)}&p=${playerParam}`
    : `r=${encodeURIComponent(pollId)}`;
  const fallbackQuery = `rsvp/?${queryStr}`;
  const appRoot = buildAppRootUrl(baseHref);
  if (!appRoot) {
    return fallbackQuery;
  }
  try {
    const url = new URL('rsvp/', appRoot);
    return `${url.toString()}?${queryStr}`;
  } catch {
    return fallbackQuery;
  }
};

export const generateGuestRsvpId = (): string => `g_${generateRsvpPollToken()}`;

export const buildGuestRsvpUrl = (pollId: string, baseHref?: string): string => {
  if (!isValidRsvpPollToken(pollId)) return '';
  const queryStr = `r=${encodeURIComponent(pollId)}&guest=1`;
  const fallbackQuery = `rsvp/?${queryStr}`;
  const appRoot = buildAppRootUrl(baseHref);
  if (!appRoot) return fallbackQuery;
  try {
    const url = new URL('rsvp/', appRoot);
    return `${url.toString()}?${queryStr}`;
  } catch {
    return fallbackQuery;
  }
};

export const isGuestRsvpSearchParam = (searchParams: URLSearchParams | null | undefined): boolean => {
  const raw = (searchParams?.get('guest') || '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
};

export const buildRsvpPollPlayers = (team: Team): { players: RsvpPollPlayer[]; playerIds: string[] } => {
  const seen = new Set<string>();
  const players: RsvpPollPlayer[] = [];
  const playerIds: string[] = [];

  for (const p of team.players) {
    const id = sanitizeFirestoreId(p.id, 'p');
    if (seen.has(id)) continue;
    seen.add(id);
    const name = clampStr(p.name.trim(), 100) || 'Player';
    players.push({ id, name });
    playerIds.push(id);
    if (players.length >= 100) break;
  }

  return { players, playerIds };
};

export const computeRsvpPollPlayersSignature = (
  players: ReadonlyArray<{ id: string; name: string }>
): string => JSON.stringify(players.map((p) => ({ id: p.id, name: p.name })));

export const computeRsvpPollMetaSignatureFromPoll = (poll: RsvpPoll): string =>
  JSON.stringify({
    pollId: poll.id,
    teamName: clampStr(poll.teamName.trim(), 120) || 'My JTT Team',
    date: clampStr(poll.date, 64),
    opponent: clampStr(poll.opponent, 120),
    location: clampStr(poll.location, 160),
    homeAway: poll.homeAway === 'Away' ? 'Away' : 'Home',
    checkInTime: clampStr(poll.checkInTime, 40),
    doublesTime: clampStr(poll.doublesTime, 40),
    singlesTime: clampStr(poll.singlesTime, 40),
    startTime: typeof poll.startTime === 'string' ? clampStr(poll.startTime, 40) : '',
    endTime: typeof poll.endTime === 'string' ? clampStr(poll.endTime, 40) : '',
    roundCount:
      poll.roundCount === 1 || poll.roundCount === 2 || poll.roundCount === 3
        ? poll.roundCount
        : null,
    players: poll.players.map((p) => ({ id: p.id, name: p.name }))
  });

export const computeRsvpPollMetaSignatureFromTeam = (pollId: string, team: Team): string => {
  const m = team.matchInfo;
  const { players } = buildRsvpPollPlayers(team);
  return JSON.stringify({
    pollId,
    teamName: clampStr(team.name.trim(), 120) || 'My JTT Team',
    date: clampStr(m.date, 64),
    opponent: clampStr(m.opponent, 120),
    location: clampStr(m.location, 160),
    homeAway: m.homeAway === 'Away' ? 'Away' : 'Home',
    checkInTime: clampStr(m.checkInTime, 40),
    doublesTime: clampStr(m.doublesTime, 40),
    singlesTime: clampStr(m.singlesTime, 40),
    startTime: typeof m.startTime === 'string' ? clampStr(m.startTime, 40) : '',
    endTime: typeof m.endTime === 'string' ? clampStr(m.endTime, 40) : '',
    roundCount:
      m.roundCount === 1 || m.roundCount === 2 || m.roundCount === 3 ? m.roundCount : null,
    players
  });
};

const parseRsvpPollDoc = (pollId: string, raw: Record<string, unknown>): RsvpPoll => {
  const rawPlayers = Array.isArray(raw.players) ? raw.players : [];
  const players: RsvpPollPlayer[] = [];
  const seen = new Set<string>();
  for (const item of rawPlayers) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id ? rec.id : '';
    const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    players.push({ id, name });
    if (players.length >= 100) break;
  }
  const playerIds = Array.isArray(raw.playerIds)
    ? raw.playerIds.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, 100)
    : players.map((p) => p.id);

  const startTime = typeof raw.startTime === 'string' ? clampStr(raw.startTime, 40) : undefined;
  const endTime = typeof raw.endTime === 'string' ? clampStr(raw.endTime, 40) : undefined;
  const roundCount =
    raw.roundCount === 1 || raw.roundCount === 2 || raw.roundCount === 3 ? raw.roundCount : undefined;

  return {
    id: pollId,
    ownerId: typeof raw.ownerId === 'string' ? raw.ownerId : '',
    teamId: typeof raw.teamId === 'string' ? raw.teamId : '',
    teamName: typeof raw.teamName === 'string' && raw.teamName.trim() ? raw.teamName.trim() : 'JTT Team',
    date: typeof raw.date === 'string' ? raw.date : '',
    opponent: typeof raw.opponent === 'string' ? raw.opponent : '',
    location: typeof raw.location === 'string' ? raw.location : '',
    homeAway: raw.homeAway === 'Away' ? 'Away' : 'Home',
    checkInTime: typeof raw.checkInTime === 'string' ? raw.checkInTime : '',
    doublesTime: typeof raw.doublesTime === 'string' ? raw.doublesTime : '',
    singlesTime: typeof raw.singlesTime === 'string' ? raw.singlesTime : '',
    ...(startTime !== undefined ? { startTime } : {}),
    ...(endTime !== undefined ? { endTime } : {}),
    ...(roundCount !== undefined ? { roundCount } : {}),
    players,
    playerIds,
    isOpen: raw.isOpen !== false
  };
};

const extractServerTimestampMs = (rawUpdatedAt: unknown): number | undefined => {
  if (!rawUpdatedAt || typeof rawUpdatedAt !== 'object') return undefined;
  const candidate = rawUpdatedAt as { toMillis?: unknown; seconds?: unknown; nanoseconds?: unknown };
  if (typeof candidate.toMillis === 'function') {
    const ms = Number((candidate.toMillis as () => number)());
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  if (typeof candidate.seconds === 'number' && Number.isFinite(candidate.seconds) && candidate.seconds > 0) {
    const nanos = typeof candidate.nanoseconds === 'number' && Number.isFinite(candidate.nanoseconds) ? candidate.nanoseconds : 0;
    const ms = Math.round(candidate.seconds * 1000 + nanos / 1e6);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return undefined;
};

export const getEffectiveRsvpResponseTs = (resp: Pick<RsvpResponse, 'updatedAtMs' | 'serverUpdatedAtMs'>): number =>
  typeof resp.serverUpdatedAtMs === 'number' && Number.isFinite(resp.serverUpdatedAtMs) && resp.serverUpdatedAtMs > 0
    ? resp.serverUpdatedAtMs
    : resp.updatedAtMs;

export const parseRsvpResponseDoc = (docId: string, raw: Record<string, unknown>): RsvpResponse => {
  const status: PlayerStatus =
    raw.status === 'in' || raw.status === 'out' || raw.status === 'pending' ? raw.status : 'pending';
  const availabilityWindow: AvailabilityWindow =
    raw.availabilityWindow === '1st Hr' || raw.availabilityWindow === '2nd Hr' ? raw.availabilityWindow : 'full';
  const serverUpdatedAtMs = extractServerTimestampMs(raw.updatedAt);
  const rawServerMs =
    typeof raw.serverUpdatedAtMs === 'number' && Number.isFinite(raw.serverUpdatedAtMs) && raw.serverUpdatedAtMs > 0
      ? raw.serverUpdatedAtMs
      : serverUpdatedAtMs;
  const updatedAtMs =
    typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs) && raw.updatedAtMs > 0
      ? raw.updatedAtMs
      : rawServerMs || Date.now();
  return {
    playerId: typeof raw.playerId === 'string' && raw.playerId ? raw.playerId : docId,
    status,
    availabilityWindow: status === 'in' ? availabilityWindow : 'full',
    note: clampStr(raw.note, MAX_NOTE_LEN).trim(),
    updatedAtMs,
    ...(rawServerMs ? { serverUpdatedAtMs: rawServerMs } : {})
  };
};

export const parseGuestRsvpResponseDoc = (
  docId: string,
  raw: Record<string, unknown>
): GuestRsvpResponse | null => {
  const guestId =
    typeof raw.guestId === 'string' && isValidRsvpPollToken(raw.guestId)
      ? raw.guestId
      : isValidRsvpPollToken(docId)
        ? docId
        : '';
  const firstName = clampStr(raw.firstName, MAX_GUEST_NAME_PART_LEN).trim();
  const lastName = clampStr(raw.lastName, MAX_GUEST_NAME_PART_LEN).trim();
  const parentPhone = formatPhoneInput(clampStr(raw.parentPhone, 24).trim());
  if (!guestId || !firstName || !lastName || parentPhone.replace(/\D/g, '').length < 7) {
    return null;
  }
  const status: 'in' | 'out' = raw.status === 'out' ? 'out' : 'in';
  const serverUpdatedAtMs = extractServerTimestampMs(raw.updatedAt);
  const rawServerMs =
    typeof raw.serverUpdatedAtMs === 'number' &&
    Number.isFinite(raw.serverUpdatedAtMs) &&
    raw.serverUpdatedAtMs > 0
      ? raw.serverUpdatedAtMs
      : serverUpdatedAtMs;
  const updatedAtMs =
    typeof raw.updatedAtMs === 'number' && Number.isFinite(raw.updatedAtMs) && raw.updatedAtMs > 0
      ? raw.updatedAtMs
      : rawServerMs || Date.now();
  return {
    guestId,
    firstName,
    lastName,
    parentPhone,
    status,
    note: clampStr(raw.note, MAX_NOTE_LEN).trim(),
    updatedAtMs,
    ...(rawServerMs ? { serverUpdatedAtMs: rawServerMs } : {})
  };
};

export interface ReconcileGuestRsvpResult {
  team: Team;
  changed: boolean;
  mergedPlayers: Player[];
  events: RsvpActivityItem[];
}

export const reconcileGuestRsvpResponsesIntoTeam = (
  team: Team,
  guestResponses: GuestRsvpResponse[],
  liveChangedGuestIds?: ReadonlySet<string>
): ReconcileGuestRsvpResult => {
  if (guestResponses.length === 0) {
    return { team, changed: false, mergedPlayers: [], events: [] };
  }

  const nextPlayers = [...team.players];
  const removedFromAll = new Set<string>();
  const mergedPlayers: Player[] = [];
  const events: RsvpActivityItem[] = [];
  let changed = false;

  for (const guest of guestResponses) {
    const fullName = `${guest.firstName.trim()} ${guest.lastName.trim()}`.trim().slice(0, 100);
    if (!fullName) continue;

    const guestNameKey = normalizeMatchText(fullName);
    const guestPhones = normalizePlayerPhones([guest.parentPhone]);
    const hasServerTs =
      typeof guest.serverUpdatedAtMs === 'number' &&
      Number.isFinite(guest.serverUpdatedAtMs) &&
      guest.serverUpdatedAtMs > 0;
    const respTs = getEffectiveRsvpResponseTs(guest);
    const isLiveChange = Boolean(liveChangedGuestIds && liveChangedGuestIds.has(guest.guestId));
    const nextNote = guest.note ? guest.note.trim().slice(0, MAX_NOTE_LEN) : undefined;
    const eventTimestamp = hasServerTs ? respTs : guest.updatedAtMs || Date.now();

    const existingIdx = nextPlayers.findIndex(
      (p) =>
        p.id === guest.guestId ||
        (guestNameKey && normalizeMatchText(p.name) === guestNameKey)
    );

    if (existingIdx >= 0) {
      const p = nextPlayers[existingIdx];
      const prevResponseTs =
        typeof p.rsvpResponseTs === 'number' && Number.isFinite(p.rsvpResponseTs) && p.rsvpResponseTs >= 0
          ? p.rsvpResponseTs
          : p.rsvpUpdatedAtMs || 0;

      const existingPhones = getPlayerPhones(p);
      const mergedPhones = normalizePlayerPhones([...existingPhones, ...guestPhones]);
      const existingPhoneKeys = new Set(existingPhones.map((ph) => phoneDedupeKey(ph) || ph));
      const phoneAdded = mergedPhones.some((ph) => !existingPhoneKeys.has(phoneDedupeKey(ph) || ph));

      const statusOrNoteDiffers =
        p.status !== guest.status || (p.rsvpNote || '') !== (nextNote || '');
      const contentDiffers = statusOrNoteDiffers || phoneAdded;
      const shouldApply = isLiveChange
        ? contentDiffers || respTs > prevResponseTs
        : respTs > prevResponseTs || phoneAdded;

      if (!shouldApply) continue;

      changed = true;
      const nextResponseTs = hasServerTs
        ? respTs
        : isLiveChange
          ? typeof p.rsvpResponseTs === 'number' && Number.isFinite(p.rsvpResponseTs) && p.rsvpResponseTs >= 0
            ? p.rsvpResponseTs
            : 0
          : Math.max(prevResponseTs, respTs);
      const isFirstEverSubmission = prevResponseTs === 0 && !p.rsvpUpdatedAtMs;

      const applyStatusUpdate = isLiveChange || respTs > prevResponseTs;
      const nextStatus: PlayerStatus = applyStatusUpdate ? guest.status : p.status;
      const resolvedNote = applyStatusUpdate ? nextNote : p.rsvpNote;

      if (applyStatusUpdate && nextStatus !== 'in') {
        removedFromAll.add(p.id);
      }

      if (applyStatusUpdate && (statusOrNoteDiffers || isFirstEverSubmission)) {
        const pulledFromCourts: string[] = [];
        for (const c of team.courts) {
          if (c.isDefaulted) continue;
          if (!c.slots.includes(p.id)) continue;
          if (nextStatus !== 'in') {
            pulledFromCourts.push(c.label);
          }
        }
        events.push(
          buildRsvpActivityItem({
            teamId: team.id,
            teamName: team.name,
            playerId: p.id,
            playerName: p.name,
            prevStatus: p.status,
            prevWindow: p.availabilityWindow,
            prevNote: p.rsvpNote,
            nextStatus,
            nextWindow: undefined,
            nextNote: resolvedNote,
            pulledFromCourts,
            timestamp: eventTimestamp
          })
        );
      }

      const { rsvpNote: _oldN, parentPhone: _oldP, parentPhones: _oldPs, ...basePlayer } = p;
      void _oldN;
      void _oldP;
      void _oldPs;
      const updatedPlayer: Player = {
        ...basePlayer,
        status: nextStatus,
        available: nextStatus === 'in',
        ...(mergedPhones[0] ? { parentPhone: mergedPhones[0] } : {}),
        ...(mergedPhones.length > 1 ? { parentPhones: mergedPhones } : {}),
        ...(resolvedNote ? { rsvpNote: resolvedNote } : {}),
        rsvpUpdatedAtMs: Math.max(p.rsvpUpdatedAtMs || 0, eventTimestamp),
        rsvpResponseTs: nextResponseTs
      };
      nextPlayers[existingIdx] = updatedPlayer;
      mergedPlayers.push(updatedPlayer);
    } else if (nextPlayers.length < 100) {
      changed = true;
      const newPlayer: Player = {
        id: guest.guestId,
        name: fullName,
        gender: '',
        status: guest.status,
        available: guest.status === 'in',
        ...(guestPhones[0] ? { parentPhone: guestPhones[0] } : {}),
        ...(guestPhones.length > 1 ? { parentPhones: guestPhones } : {}),
        ...(nextNote ? { rsvpNote: nextNote } : {}),
        rsvpUpdatedAtMs: eventTimestamp,
        rsvpResponseTs: hasServerTs ? respTs : eventTimestamp
      };
      nextPlayers.push(newPlayer);
      mergedPlayers.push(newPlayer);
      events.push(
        buildRsvpActivityItem({
          teamId: team.id,
          teamName: team.name,
          playerId: newPlayer.id,
          playerName: newPlayer.name,
          prevStatus: 'pending',
          prevWindow: undefined,
          prevNote: undefined,
          nextStatus: guest.status,
          nextWindow: undefined,
          nextNote,
          pulledFromCourts: [],
          timestamp: eventTimestamp
        })
      );
    }
  }

  if (!changed) {
    return { team, changed: false, mergedPlayers: [], events: [] };
  }

  const nextCourts =
    removedFromAll.size > 0
      ? team.courts.map((c) => ({
          ...c,
          slots: c.slots.map((sid) => (sid && removedFromAll.has(sid) ? '' : sid))
        }))
      : team.courts;

  return {
    team: { ...team, players: nextPlayers, courts: nextCourts },
    changed: true,
    mergedPlayers,
    events
  };
};

export interface ReconcileRsvpResult {
  team: Team;
  changed: boolean;
  events: RsvpActivityItem[];
}

export const reconcileRsvpResponsesIntoTeam = (
  team: Team,
  responses: RsvpResponse[],
  liveChangedPlayerIds?: ReadonlySet<string>
): ReconcileRsvpResult => {
  if (responses.length === 0) {
    return { team, changed: false, events: [] };
  }

  const respByPlayer = new Map<string, RsvpResponse>();
  for (const resp of responses) {
    respByPlayer.set(resp.playerId, resp);
  }

  const removedFromAll = new Set<string>();
  const restrictedWave = new Map<string, '1st Hr' | '2nd Hr'>();
  const events: RsvpActivityItem[] = [];
  const prevPendingCount = team.players.filter((p) => p.status === 'pending').length;
  let nextPendingCount = prevPendingCount;
  let changed = false;

  const nextPlayers = team.players.map((p) => {
    const cleanId = sanitizeFirestoreId(p.id, 'p');
    const resp = respByPlayer.get(p.id) || (cleanId !== p.id ? respByPlayer.get(cleanId) : undefined);
    if (!resp) return p;

    const hasServerTs =
      typeof resp.serverUpdatedAtMs === 'number' &&
      Number.isFinite(resp.serverUpdatedAtMs) &&
      resp.serverUpdatedAtMs > 0;
    const respTs = getEffectiveRsvpResponseTs(resp);
    const prevResponseTs =
      typeof p.rsvpResponseTs === 'number' && Number.isFinite(p.rsvpResponseTs) && p.rsvpResponseTs >= 0
        ? p.rsvpResponseTs
        : p.rsvpUpdatedAtMs || 0;
    const isLiveChange = Boolean(
      liveChangedPlayerIds &&
        (liveChangedPlayerIds.has(resp.playerId) || liveChangedPlayerIds.has(p.id) || liveChangedPlayerIds.has(cleanId))
    );

    const nextWindow =
      resp.status === 'in' &&
      (resp.availabilityWindow === '1st Hr' || resp.availabilityWindow === '2nd Hr')
        ? resp.availabilityWindow
        : undefined;
    const nextNote = resp.note ? resp.note : undefined;
    const contentDiffers =
      p.status !== resp.status ||
      (p.availabilityWindow || 'full') !== (nextWindow || 'full') ||
      (p.rsvpNote || '') !== (nextNote || '');

    const shouldApply = isLiveChange ? contentDiffers || respTs > prevResponseTs : respTs > prevResponseTs;
    if (!shouldApply) return p;

    changed = true;
    // When Firestore has resolved the server timestamp, anchor rsvpResponseTs strictly to the server clock
    // so local clock skew (including same-browser pending writes) can never block a future update.
    const nextResponseTs = hasServerTs
      ? respTs
      : isLiveChange
        ? typeof p.rsvpResponseTs === 'number' && Number.isFinite(p.rsvpResponseTs) && p.rsvpResponseTs >= 0
          ? p.rsvpResponseTs
          : 0
        : respTs;
    const eventTimestamp = hasServerTs ? respTs : resp.updatedAtMs || Date.now();
    const isFirstEverSubmission = prevResponseTs === 0 && !p.rsvpUpdatedAtMs;

    if (resp.status !== 'in') {
      removedFromAll.add(p.id);
    } else if (nextWindow) {
      restrictedWave.set(p.id, nextWindow);
    }

    if (contentDiffers || isFirstEverSubmission) {
      if (p.status === 'pending' && resp.status !== 'pending') nextPendingCount -= 1;
      if (p.status !== 'pending' && resp.status === 'pending') nextPendingCount += 1;

      const pulledFromCourts: string[] = [];
      for (const c of team.courts) {
        if (c.isDefaulted) continue;
        if (!c.slots.includes(p.id)) continue;
        if (resp.status !== 'in' || (nextWindow && c.timeSlot !== nextWindow)) {
          pulledFromCourts.push(c.label);
        }
      }

      events.push(
        buildRsvpActivityItem({
          teamId: team.id,
          teamName: team.name,
          playerId: p.id,
          playerName: p.name,
          prevStatus: p.status,
          prevWindow: p.availabilityWindow,
          prevNote: p.rsvpNote,
          nextStatus: resp.status,
          nextWindow,
          nextNote,
          pulledFromCourts,
          timestamp: eventTimestamp
        })
      );
    }

    const { availabilityWindow: _oldW, rsvpNote: _oldN, ...basePlayer } = p;
    void _oldW;
    void _oldN;
    return {
      ...basePlayer,
      status: resp.status,
      available: resp.status === 'in',
      ...(nextWindow ? { availabilityWindow: nextWindow } : {}),
      ...(nextNote ? { rsvpNote: nextNote } : {}),
      rsvpUpdatedAtMs: Math.max(p.rsvpUpdatedAtMs || 0, eventTimestamp),
      rsvpResponseTs: nextResponseTs
    };
  });

  if (!changed) {
    return { team, changed: false, events: [] };
  }

  if (events.length > 0 && prevPendingCount > 0 && nextPendingCount === 0) {
    const latestTs = Math.max(...events.map((e) => e.timestamp));
    events.push({
      id: `rsvp_ready_${team.id}_${latestTs}`,
      teamId: team.id,
      teamName: team.name,
      title: `All RSVPs in — ${team.name}`,
      message: `Everyone on ${team.name} has responded. Ready to finalize your lineup.`,
      kind: 'ready',
      timestamp: latestTs + 1,
      unread: true,
      targetStep: 2
    });
  }

  const nextCourts =
    removedFromAll.size > 0 || restrictedWave.size > 0
      ? team.courts.map((c) => ({
          ...c,
          slots: c.slots.map((sid) => {
            if (!sid) return '';
            if (removedFromAll.has(sid)) return '';
            const onlyWave = restrictedWave.get(sid);
            if (onlyWave && c.timeSlot !== onlyWave) return '';
            return sid;
          })
        }))
      : team.courts;

  return {
    team: { ...team, players: nextPlayers, courts: nextCourts },
    changed: true,
    events
  };
};

export async function createRsvpPoll(
  team: Team,
  workspaceOwnerId: string,
  actorUid: string
): Promise<RsvpPoll> {
  const pollId = generateRsvpPollToken();
  const path = `rsvpPolls/${pollId}`;
  const { players, playerIds } = buildRsvpPollPlayers(team);
  const m = team.matchInfo;
  const teamId = sanitizeFirestoreId(team.id, 'team');
  const teamName = clampStr(team.name.trim(), 120) || 'My JTT Team';
  const homeAway = m.homeAway === 'Away' ? 'Away' : 'Home';

  const startTime = typeof m.startTime === 'string' ? clampStr(m.startTime, 40) : undefined;
  const endTime = typeof m.endTime === 'string' ? clampStr(m.endTime, 40) : undefined;
  const roundCount =
    m.roundCount === 1 || m.roundCount === 2 || m.roundCount === 3 ? m.roundCount : undefined;

  const payload = {
    id: pollId,
    ownerId: workspaceOwnerId,
    teamId,
    teamName,
    date: clampStr(m.date, 64),
    opponent: clampStr(m.opponent, 120),
    location: clampStr(m.location, 160),
    homeAway,
    checkInTime: clampStr(m.checkInTime, 40),
    doublesTime: clampStr(m.doublesTime, 40),
    singlesTime: clampStr(m.singlesTime, 40),
    ...(startTime !== undefined ? { startTime } : {}),
    ...(endTime !== undefined ? { endTime } : {}),
    ...(roundCount !== undefined ? { roundCount } : {}),
    players,
    playerIds,
    isOpen: true,
    updatedByUid: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(doc(db, 'rsvpPolls', pollId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: pollId,
    ownerId: workspaceOwnerId,
    teamId,
    teamName,
    date: payload.date,
    opponent: payload.opponent,
    location: payload.location,
    homeAway,
    checkInTime: payload.checkInTime,
    doublesTime: payload.doublesTime,
    singlesTime: payload.singlesTime,
    ...(startTime !== undefined ? { startTime } : {}),
    ...(endTime !== undefined ? { endTime } : {}),
    ...(roundCount !== undefined ? { roundCount } : {}),
    players,
    playerIds,
    isOpen: true
  };
}

export async function syncRsvpPollMetadata(
  pollId: string,
  team: Team,
  actorUid: string,
  isOpen?: boolean
): Promise<void> {
  if (!isValidRsvpPollToken(pollId)) return;
  const path = `rsvpPolls/${pollId}`;
  const { players, playerIds } = buildRsvpPollPlayers(team);
  const m = team.matchInfo;
  const startTime = typeof m.startTime === 'string' ? clampStr(m.startTime, 40) : undefined;
  const endTime = typeof m.endTime === 'string' ? clampStr(m.endTime, 40) : undefined;
  const roundCount =
    m.roundCount === 1 || m.roundCount === 2 || m.roundCount === 3 ? m.roundCount : undefined;

  const patch: Record<string, unknown> = {
    teamName: clampStr(team.name.trim(), 120) || 'My JTT Team',
    date: clampStr(m.date, 64),
    opponent: clampStr(m.opponent, 120),
    location: clampStr(m.location, 160),
    homeAway: m.homeAway === 'Away' ? 'Away' : 'Home',
    checkInTime: clampStr(m.checkInTime, 40),
    doublesTime: clampStr(m.doublesTime, 40),
    singlesTime: clampStr(m.singlesTime, 40),
    ...(startTime !== undefined ? { startTime } : {}),
    ...(endTime !== undefined ? { endTime } : {}),
    ...(roundCount !== undefined ? { roundCount } : {}),
    players,
    playerIds,
    updatedByUid: actorUid,
    updatedAt: serverTimestamp()
  };
  if (typeof isOpen === 'boolean') {
    patch.isOpen = isOpen;
  }

  try {
    await updateDoc(doc(db, 'rsvpPolls', pollId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setRsvpPollOpenState(
  pollId: string,
  isOpen: boolean,
  actorUid: string
): Promise<void> {
  if (!isValidRsvpPollToken(pollId)) return;
  const path = `rsvpPolls/${pollId}`;
  try {
    await updateDoc(doc(db, 'rsvpPolls', pollId), {
      isOpen,
      updatedByUid: actorUid,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchRsvpPollPublic(pollId: string): Promise<RsvpPoll | null> {
  if (!isValidRsvpPollToken(pollId)) return null;
  const path = `rsvpPolls/${pollId}`;
  const pollRef = doc(db, 'rsvpPolls', pollId);
  try {
    let snap;
    try {
      snap = await getDocFromServer(pollRef);
    } catch (serverErr) {
      const msg = serverErr instanceof Error ? serverErr.message : String(serverErr);
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        throw serverErr;
      }
      snap = await getDoc(pollRef);
    }
    if (!snap.exists()) return null;
    return parseRsvpPollDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function submitParentRsvpResponse(
  pollId: string,
  input: {
    playerId: string;
    status: PlayerStatus;
    availabilityWindow: AvailabilityWindow;
    note: string;
  }
): Promise<RsvpResponse> {
  if (!isValidRsvpPollToken(pollId)) {
    throw new Error('Invalid RSVP link.');
  }
  const cleanPlayerId = sanitizeFirestoreId(input.playerId, 'p');
  const status: PlayerStatus =
    input.status === 'in' || input.status === 'out' || input.status === 'pending'
      ? input.status
      : 'pending';
  const availabilityWindow: AvailabilityWindow =
    status === 'in' && (input.availabilityWindow === '1st Hr' || input.availabilityWindow === '2nd Hr')
      ? input.availabilityWindow
      : 'full';
  const note = clampStr(input.note.trim(), MAX_NOTE_LEN);
  const prevReceipt = readParentRsvpReceipt(pollId, cleanPlayerId);
  const updatedAtMs = Math.max(Date.now(), (prevReceipt?.updatedAtMs || 0) + 1);
  const path = `rsvpPolls/${pollId}/responses/${cleanPlayerId}`;

  try {
    await setDoc(doc(db, 'rsvpPolls', pollId, 'responses', cleanPlayerId), {
      playerId: cleanPlayerId,
      status,
      availabilityWindow,
      note,
      updatedAtMs,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  const saved: RsvpResponse = {
    playerId: cleanPlayerId,
    status,
    availabilityWindow,
    note,
    updatedAtMs
  };
  writeParentRsvpReceipt(pollId, saved);
  return saved;
}

export async function submitGuestRsvpResponse(
  pollId: string,
  input: {
    guestId?: string;
    firstName: string;
    lastName: string;
    parentPhone: string;
    status: 'in' | 'out';
    note: string;
  }
): Promise<GuestRsvpResponse> {
  if (!isValidRsvpPollToken(pollId)) {
    throw new Error('Invalid RSVP link.');
  }
  const firstName = clampStr(input.firstName.trim(), MAX_GUEST_NAME_PART_LEN);
  const lastName = clampStr(input.lastName.trim(), MAX_GUEST_NAME_PART_LEN);
  const formattedPhone = formatPhoneInput(input.parentPhone.trim()).slice(0, 24);
  if (!firstName || !lastName) {
    throw new Error('Please enter both first and last name.');
  }
  if (formattedPhone.replace(/\D/g, '').length < 7) {
    throw new Error('Please enter a valid parent phone number.');
  }
  const prevReceipt = readGuestRsvpReceipt(pollId);
  const guestId =
    input.guestId && isValidRsvpPollToken(input.guestId)
      ? input.guestId
      : prevReceipt?.guestId && isValidRsvpPollToken(prevReceipt.guestId)
        ? prevReceipt.guestId
        : generateGuestRsvpId();
  const status: 'in' | 'out' = input.status === 'out' ? 'out' : 'in';
  const note = clampStr(input.note.trim(), MAX_NOTE_LEN);
  const updatedAtMs = Math.max(Date.now(), (prevReceipt?.updatedAtMs || 0) + 1);
  const path = `rsvpPolls/${pollId}/guestResponses/${guestId}`;

  try {
    await setDoc(doc(db, 'rsvpPolls', pollId, 'guestResponses', guestId), {
      guestId,
      firstName,
      lastName,
      parentPhone: formattedPhone,
      status,
      note,
      updatedAtMs,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  const saved: GuestRsvpResponse = {
    guestId,
    firstName,
    lastName,
    parentPhone: formattedPhone,
    status,
    note,
    updatedAtMs
  };
  writeGuestRsvpReceipt(pollId, saved);
  return saved;
}

export interface RsvpResponsesSnapshotMeta {
  liveChangedPlayerIds: Set<string>;
  hasPendingWrites: boolean;
}

export function subscribeToRsvpPollAndResponses(
  pollId: string,
  callbacks: {
    onPoll: (poll: RsvpPoll | null) => void;
    onResponses: (responses: RsvpResponse[], meta: RsvpResponsesSnapshotMeta) => void;
    includeGuests?: boolean;
    onGuestResponses?: (responses: GuestRsvpResponse[], meta: RsvpResponsesSnapshotMeta) => void;
    onError: (error: unknown) => void;
  }
): () => void {
  if (!isValidRsvpPollToken(pollId)) {
    callbacks.onPoll(null);
    callbacks.onResponses([], { liveChangedPlayerIds: new Set(), hasPendingWrites: false });
    callbacks.onGuestResponses?.([], { liveChangedPlayerIds: new Set(), hasPendingWrites: false });
    return () => {};
  }

  const pollPath = `rsvpPolls/${pollId}`;
  const responsesPath = `rsvpPolls/${pollId}/responses`;
  const guestsPath = `rsvpPolls/${pollId}/guestResponses`;

  const unsubPoll = onSnapshot(
    doc(db, 'rsvpPolls', pollId),
    (snap) => {
      if (!snap.exists()) {
        callbacks.onPoll(null);
        return;
      }
      callbacks.onPoll(parseRsvpPollDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, pollPath);
      } catch (wrapped) {
        callbacks.onError(wrapped);
      }
    }
  );

  let hasDeliveredInitialResponses = false;
  const unsubResponses = onSnapshot(
    query(collection(db, 'rsvpPolls', pollId, 'responses'), limit(100)),
    (snap) => {
      const list: RsvpResponse[] = [];
      snap.forEach((docSnap) => {
        list.push(parseRsvpResponseDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
      });
      const liveChangedPlayerIds = new Set<string>();
      if (hasDeliveredInitialResponses) {
        snap.docChanges().forEach((change) => {
          if (change.type === 'added' || change.type === 'modified') {
            const raw = change.doc.data() as Record<string, unknown>;
            const pid = typeof raw.playerId === 'string' && raw.playerId ? raw.playerId : change.doc.id;
            liveChangedPlayerIds.add(pid);
            liveChangedPlayerIds.add(change.doc.id);
          }
        });
      }
      hasDeliveredInitialResponses = true;
      callbacks.onResponses(list, {
        liveChangedPlayerIds,
        hasPendingWrites: snap.metadata.hasPendingWrites
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, responsesPath);
      } catch (wrapped) {
        callbacks.onError(wrapped);
      }
    }
  );

  let hasDeliveredInitialGuests = false;
  const unsubGuests =
    callbacks.includeGuests && callbacks.onGuestResponses
      ? onSnapshot(
          query(collection(db, 'rsvpPolls', pollId, 'guestResponses'), limit(100)),
          (snap) => {
            const list: GuestRsvpResponse[] = [];
            snap.forEach((docSnap) => {
              const parsed = parseGuestRsvpResponseDoc(
                docSnap.id,
                docSnap.data() as Record<string, unknown>
              );
              if (parsed) list.push(parsed);
            });
            const liveChangedGuestIds = new Set<string>();
            if (hasDeliveredInitialGuests) {
              snap.docChanges().forEach((change) => {
                if (change.type === 'added' || change.type === 'modified') {
                  const raw = change.doc.data() as Record<string, unknown>;
                  const gid =
                    typeof raw.guestId === 'string' && raw.guestId ? raw.guestId : change.doc.id;
                  liveChangedGuestIds.add(gid);
                  liveChangedGuestIds.add(change.doc.id);
                }
              });
            }
            hasDeliveredInitialGuests = true;
            callbacks.onGuestResponses?.(list, {
              liveChangedPlayerIds: liveChangedGuestIds,
              hasPendingWrites: snap.metadata.hasPendingWrites
            });
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, guestsPath);
            } catch (wrapped) {
              callbacks.onError(wrapped);
            }
          }
        )
      : null;

  return () => {
    unsubPoll();
    unsubResponses();
    unsubGuests?.();
  };
}

export const readParentRsvpReceipt = (pollId: string, playerId: string): RsvpResponse | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${RECEIPT_PREFIX}${pollId}:${playerId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return parseRsvpResponseDoc(playerId, parsed);
  } catch {
    return null;
  }
};

export const writeParentRsvpReceipt = (pollId: string, response: RsvpResponse): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${RECEIPT_PREFIX}${pollId}:${response.playerId}`,
      JSON.stringify(response)
    );
  } catch {
    // Ignore storage errors on restricted mobile browsers
  }
};

export const readGuestRsvpReceipt = (pollId: string): GuestRsvpResponse | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${GUEST_RECEIPT_PREFIX}${pollId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const gid = typeof parsed.guestId === 'string' ? parsed.guestId : '';
    return parseGuestRsvpResponseDoc(gid, parsed);
  } catch {
    return null;
  }
};

export const writeGuestRsvpReceipt = (pollId: string, response: GuestRsvpResponse): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${GUEST_RECEIPT_PREFIX}${pollId}`, JSON.stringify(response));
  } catch {
    // Ignore storage errors on restricted mobile browsers
  }
};

export const clearGuestRsvpReceipt = (pollId: string): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${GUEST_RECEIPT_PREFIX}${pollId}`);
  } catch {
    // Ignore storage errors on restricted mobile browsers
  }
};
