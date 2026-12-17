import type { AvailabilityWindow, CheckInSubTab, MatchInfo, PlayerStatus, StepId } from '../types';

export const NOTIFICATION_PREFS_KEY = 'jtt_notification_prefs_v1';
export const RSVP_ACTIVITY_KEY = 'jtt_rsvp_activity_v1';
export const URGENT_REMINDER_LOG_KEY = 'jtt_urgent_reminder_log_v1';
export const SEEN_NOTIFICATIONS_KEY = 'jtt_seen_notifications_v1';

const MAX_ACTIVITY_ITEMS = 25;
const MAX_SEEN_NOTIFICATION_IDS = 60;

export interface NotificationPrefs {
  enabled: boolean;
  rsvpUpdates: boolean;
  lineupDrops: boolean;
  urgentReminders: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  enabled: false,
  rsvpUpdates: true,
  lineupDrops: true,
  urgentReminders: true
};

export type RsvpActivityKind = 'rsvp' | 'change' | 'drop' | 'note' | 'ready';

export interface RsvpActivityItem {
  id: string;
  teamId: string;
  teamName: string;
  playerId?: string;
  playerName?: string;
  title: string;
  message: string;
  kind: RsvpActivityKind;
  timestamp: number;
  unread: boolean;
  targetStep: StepId;
  checkInSubTab?: CheckInSubTab;
}

export type BrowserNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export interface NotificationSupportInfo {
  supported: boolean;
  permission: BrowserNotificationPermission;
  isIOSBrowserTab: boolean;
}

export const getNotificationSupportInfo = (): NotificationSupportInfo => {
  if (typeof window === 'undefined') {
    return { supported: false, permission: 'unsupported', isIOSBrowserTab: false };
  }
  const ua = (window.navigator?.userAgent || '').toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (window.navigator?.platform === 'MacIntel' && window.navigator?.maxTouchPoints > 1);
  const isStandalone =
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  const isIOSBrowserTab = isIOS && !isStandalone;
  if (!('Notification' in window)) {
    return { supported: false, permission: 'unsupported', isIOSBrowserTab };
  }
  return {
    supported: true,
    permission: window.Notification.permission as BrowserNotificationPermission,
    isIOSBrowserTab
  };
};

export const readNotificationPrefs = (): NotificationPrefs => {
  if (typeof window === 'undefined') return { ...DEFAULT_NOTIFICATION_PREFS };
  try {
    const raw = window.localStorage.getItem(NOTIFICATION_PREFS_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs> | null;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_NOTIFICATION_PREFS };
    return {
      enabled: Boolean(parsed.enabled),
      rsvpUpdates: parsed.rsvpUpdates !== false,
      lineupDrops: parsed.lineupDrops !== false,
      urgentReminders: parsed.urgentReminders !== false
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
};

export const writeNotificationPrefs = (prefs: NotificationPrefs): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NOTIFICATION_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
};

export const readRsvpActivity = (): RsvpActivityItem[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RSVP_ACTIVITY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RsvpActivityItem =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.title === 'string' &&
          typeof item.message === 'string' &&
          typeof item.timestamp === 'number'
      )
      .slice(0, MAX_ACTIVITY_ITEMS);
  } catch {
    return [];
  }
};

export const writeRsvpActivity = (items: RsvpActivityItem[]): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RSVP_ACTIVITY_KEY, JSON.stringify(items.slice(0, MAX_ACTIVITY_ITEMS)));
  } catch {
    // Ignore storage errors
  }
};

export const readSeenNotificationIds = (): Set<string> => {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(SEEN_NOTIFICATIONS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(-MAX_SEEN_NOTIFICATION_IDS)
    );
  } catch {
    return new Set();
  }
};

export const writeSeenNotificationIds = (ids: Set<string>): void => {
  if (typeof window === 'undefined') return;
  try {
    const arr = Array.from(ids).slice(-MAX_SEEN_NOTIFICATION_IDS);
    window.localStorage.setItem(SEEN_NOTIFICATIONS_KEY, JSON.stringify(arr));
  } catch {
    // Ignore storage errors
  }
};

export const requestBrowserNotificationPermission = async (): Promise<BrowserNotificationPermission> => {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    const result = await window.Notification.requestPermission();
    return result as BrowserNotificationPermission;
  } catch {
    return (window.Notification.permission as BrowserNotificationPermission) || 'denied';
  }
};

export interface LocalPushPayload {
  title: string;
  body: string;
  tag?: string;
  teamId?: string;
  step?: StepId;
  checkInSubTab?: CheckInSubTab;
}

export const sendLocalPushNotification = async (payload: LocalPushPayload): Promise<boolean> => {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (window.Notification.permission !== 'granted') return false;

  const options: NotificationOptions = {
    body: payload.body,
    icon: './pwa-192x192.png',
    badge: './pwa-192x192.png',
    tag: payload.tag || `jtt-${Date.now()}`,
    data: {
      teamId: payload.teamId || '',
      step: payload.step,
      checkInSubTab: payload.checkInSubTab,
      url: './'
    }
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg =
        (await navigator.serviceWorker.getRegistration()) ||
        (navigator.serviceWorker.controller ? await navigator.serviceWorker.ready : undefined);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, options);
        return true;
      }
    }
  } catch {
    // Fall back to Window Notification constructor below
  }

  try {
    const n = new window.Notification(payload.title, options);
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
};

export const hasSentUrgentReminderToday = (key: string, now = new Date()): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const todayStamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const raw = window.localStorage.getItem(URGENT_REMINDER_LOG_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Record<string, string> | null;
    return parsed?.[key] === todayStamp;
  } catch {
    return false;
  }
};

export const markUrgentReminderSentToday = (key: string, now = new Date()): void => {
  if (typeof window === 'undefined') return;
  try {
    const todayStamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const raw = window.localStorage.getItem(URGENT_REMINDER_LOG_KEY);
    const parsed: Record<string, string> =
      raw && typeof JSON.parse(raw) === 'object' ? (JSON.parse(raw) as Record<string, string>) : {};
    // Prune entries from previous days so storage stays tiny
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === todayStamp) next[k] = v;
    }
    next[key] = todayStamp;
    window.localStorage.setItem(URGENT_REMINDER_LOG_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
};

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11
};

/**
 * Parses common JTT match date formats (e.g. "Sun, Dec 13", "Dec 13, 2026", "12/13/2026", "2026-12-13")
 * into a local midnight Date. When no year is specified, picks the nearest plausible year
 * relative to `referenceNow` (handles Dec -> Jan rollover cleanly).
 */
export const parseMatchDateLocal = (raw: string, referenceNow = new Date()): Date | null => {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return null;

  // ISO YYYY-MM-DD
  const isoMatch = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const d = new Date(year, month, day);
    return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day ? d : null;
  }

  // Numeric MM/DD or MM/DD/YYYY
  const slashMatch = cleaned.match(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?:\s|$)/);
  if (slashMatch) {
    const month = Number(slashMatch[1]) - 1;
    const day = Number(slashMatch[2]);
    let year = referenceNow.getFullYear();
    if (slashMatch[3]) {
      const y = Number(slashMatch[3]);
      year = y < 100 ? 2000 + y : y;
    } else {
      year = resolveNearestYear(month, day, referenceNow);
    }
    const d = new Date(year, month, day);
    return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day ? d : null;
  }

  // Named month: e.g. "Sun, Dec 13" or "Dec 13, 2026" or "December 13"
  const namedMatch = cleaned.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i
  );
  if (namedMatch) {
    const month = MONTH_INDEX[namedMatch[1].toLowerCase()];
    const day = Number(namedMatch[2]);
    if (month === undefined || !Number.isFinite(day)) return null;
    const year = namedMatch[3]
      ? Number(namedMatch[3])
      : resolveNearestYear(month, day, referenceNow);
    const d = new Date(year, month, day);
    return d.getFullYear() === year && d.getMonth() === month && d.getDate() === day ? d : null;
  }

  return null;
};

const resolveNearestYear = (month: number, day: number, referenceNow: Date): number => {
  const baseYear = referenceNow.getFullYear();
  const refMidnight = new Date(baseYear, referenceNow.getMonth(), referenceNow.getDate()).getTime();
  const candidates = [baseYear - 1, baseYear, baseYear + 1];
  let bestYear = baseYear;
  let bestDiff = Infinity;
  for (const y of candidates) {
    const t = new Date(y, month, day).getTime();
    const diff = Math.abs(t - refMidnight);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestYear = y;
    }
  }
  return bestYear;
};

/**
 * Returns whole calendar days from `referenceNow` to `rawDate`:
 * 0 = today, 1 = tomorrow, 2 = in 2 days, -1 = yesterday, null = unparseable.
 */
export const getDaysUntilMatch = (rawDate: string, referenceNow = new Date()): number | null => {
  const parsed = parseMatchDateLocal(rawDate, referenceNow);
  if (!parsed) return null;
  const todayMidnight = new Date(
    referenceNow.getFullYear(),
    referenceNow.getMonth(),
    referenceNow.getDate()
  );
  const diffMs = parsed.getTime() - todayMidnight.getTime();
  return Math.round(diffMs / (24 * 60 * 60 * 1000));
};

const parseSingleTimeTokenToMinutes = (
  hourStr: string,
  minStr: string | undefined,
  meridiemStr: string | undefined
): number | null => {
  let hour = Number(hourStr);
  const minute = minStr ? Number(minStr) : 0;
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || minute < 0 || minute >= 60) {
    return null;
  }
  const mer = (meridiemStr || '').replace(/\./g, '').toLowerCase();
  if (mer === 'am') {
    if (hour < 1 || hour > 12) return null;
    if (hour === 12) hour = 0;
  } else if (mer === 'pm') {
    if (hour < 1 || hour > 12) return null;
    if (hour < 12) hour += 12;
  } else {
    if (hour < 0 || hour > 23) return null;
    // Bare 1-7 without AM/PM in JTT schedules refers to afternoon/evening matches
    if (hour >= 1 && hour <= 7) hour += 12;
  }
  return hour * 60 + minute;
};

const parseTimeFieldToEndMinutes = (raw: string, fallbackDurationMins: number): number | null => {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return null;

  const matches: Array<{ hour: string; min?: string; mer?: string }> = [];
  const regex = /\b(\d{1,2})(?::(\d{2})\s*(a\.?m\.?|p\.?m\.?)?|\s*(a\.?m\.?|p\.?m\.?))\b/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(cleaned)) !== null) {
    matches.push({
      hour: m[1],
      min: m[2],
      mer: m[3] || m[4]
    });
  }
  if (matches.length === 0) return null;

  // If a range is provided (e.g. "4:00 - 5:00 PM"), use the final token as the explicit end time.
  if (matches.length >= 2) {
    const endToken = matches[matches.length - 1];
    return parseSingleTimeTokenToMinutes(endToken.hour, endToken.min, endToken.mer);
  }

  const startMins = parseSingleTimeTokenToMinutes(matches[0].hour, matches[0].min, matches[0].mer);
  if (startMins === null) return null;
  return startMins + fallbackDurationMins;
};

/**
 * Computes the local Date/Time when a scheduled match finishes, using match date +
 * singles/doubles/check-in times (falling back to the end of the match day if no times are set).
 */
export const getMatchEndDateTime = (
  matchInfo: Pick<
    MatchInfo,
    'date' | 'checkInTime' | 'doublesTime' | 'singlesTime' | 'startTime' | 'endTime'
  >,
  referenceNow = new Date()
): Date | null => {
  const baseDate = parseMatchDateLocal(matchInfo.date, referenceNow);
  if (!baseDate) return null;

  const explicitEnd = matchInfo.endTime ? parseTimeFieldToEndMinutes(matchInfo.endTime, 0) : null;
  const explicitStartEnd =
    explicitEnd === null && matchInfo.startTime
      ? parseTimeFieldToEndMinutes(matchInfo.startTime, 120)
      : null;
  const singlesEnd = parseTimeFieldToEndMinutes(matchInfo.singlesTime, 60);
  const doublesEnd = parseTimeFieldToEndMinutes(
    matchInfo.doublesTime,
    singlesEnd !== null ? 60 : 120
  );

  let endMinutes: number | null = null;
  if (explicitEnd !== null) {
    endMinutes = explicitEnd;
  } else if (singlesEnd !== null || doublesEnd !== null) {
    endMinutes = Math.max(singlesEnd ?? -1, doublesEnd ?? -1);
  } else if (explicitStartEnd !== null) {
    endMinutes = explicitStartEnd;
  } else {
    endMinutes = parseTimeFieldToEndMinutes(matchInfo.checkInTime, 135);
  }

  if (endMinutes !== null && endMinutes >= 0) {
    return new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate(),
      0,
      endMinutes,
      0,
      0
    );
  }

  // No match times provided: wait until the match day itself has passed.
  return new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 1, 0, 0, 0, 0);
};

/**
 * Returns true only after the scheduled match day AND match times have passed.
 */
export const hasMatchTimePassed = (
  matchInfo: Pick<
    MatchInfo,
    'date' | 'checkInTime' | 'doublesTime' | 'singlesTime' | 'startTime' | 'endTime'
  >,
  referenceNow = new Date()
): boolean => {
  const endDate = getMatchEndDateTime(matchInfo, referenceNow);
  if (!endDate) return false;
  return referenceNow.getTime() >= endDate.getTime();
};

export const formatRsvpStatusLabel = (
  status: PlayerStatus,
  availabilityWindow?: AvailabilityWindow
): string => {
  if (status === 'in') {
    if (availabilityWindow === '1st Hr' || availabilityWindow === '2nd Hr') {
      return `IN (${availabilityWindow} only)`;
    }
    return 'IN';
  }
  if (status === 'out') return 'OUT';
  return 'Not Sure';
};

export interface ClassifyRsvpChangeInput {
  teamId: string;
  teamName: string;
  playerId: string;
  playerName: string;
  prevStatus: PlayerStatus;
  prevWindow?: AvailabilityWindow;
  prevNote?: string;
  nextStatus: PlayerStatus;
  nextWindow?: AvailabilityWindow;
  nextNote?: string;
  pulledFromCourts: string[];
  timestamp: number;
}

export const buildRsvpActivityItem = (input: ClassifyRsvpChangeInput): RsvpActivityItem => {
  const {
    teamId,
    teamName,
    playerId,
    playerName,
    prevStatus,
    prevWindow,
    prevNote,
    nextStatus,
    nextWindow,
    nextNote,
    pulledFromCourts,
    timestamp
  } = input;

  const nextLabel = formatRsvpStatusLabel(nextStatus, nextWindow);
  const prevLabel = formatRsvpStatusLabel(prevStatus, prevWindow);
  const noteSuffix = nextNote ? ` · Note: "${nextNote}"` : '';

  if (pulledFromCourts.length > 0) {
    const courtsList = pulledFromCourts.join(', ');
    return {
      id: `rsvp_${teamId}_${playerId}_${timestamp}`,
      teamId,
      teamName,
      playerId,
      playerName,
      title: `Lineup spot opened — ${playerName}`,
      message: `${playerName} updated RSVP to ${nextLabel} and was removed from ${courtsList} (${teamName}).${noteSuffix}`,
      kind: 'drop',
      timestamp,
      unread: true,
      targetStep: 2
    };
  }

  const statusChanged = prevStatus !== nextStatus || (prevWindow || 'full') !== (nextWindow || 'full');
  const hadPriorAnswer = prevStatus !== 'pending';
  const noteChanged = (prevNote || '') !== (nextNote || '') && Boolean(nextNote);

  if (!statusChanged && noteChanged) {
    return {
      id: `rsvp_${teamId}_${playerId}_${timestamp}`,
      teamId,
      teamName,
      playerId,
      playerName,
      title: `New note from ${playerName}`,
      message: `"${nextNote}" (${teamName})`,
      kind: 'note',
      timestamp,
      unread: true,
      targetStep: 1,
      checkInSubTab: 'players'
    };
  }

  if (hadPriorAnswer && statusChanged) {
    return {
      id: `rsvp_${teamId}_${playerId}_${timestamp}`,
      teamId,
      teamName,
      playerId,
      playerName,
      title: `${playerName} changed RSVP to ${nextLabel}`,
      message: `Changed from ${prevLabel} to ${nextLabel} for ${teamName}.${noteSuffix}`,
      kind: 'change',
      timestamp,
      unread: true,
      targetStep: 1,
      checkInSubTab: 'players'
    };
  }

  return {
    id: `rsvp_${teamId}_${playerId}_${timestamp}`,
    teamId,
    teamName,
    playerId,
    playerName,
    title: `${playerName} confirmed ${nextLabel}`,
    message: `Submitted availability for ${teamName}.${noteSuffix}`,
    kind: 'rsvp',
    timestamp,
    unread: true,
    targetStep: 1,
    checkInSubTab: 'players'
  };
};

export const formatRelativeTime = (ts: number, now = Date.now()): string => {
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays}d ago`;
};
