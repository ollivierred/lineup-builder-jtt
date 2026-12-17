import type { Player, Team } from "../types";
import { applyTemplateTags, attachRsvpLinkToMessage } from "./messageTemplates";
import { formatStandardPhone } from "./storage";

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
