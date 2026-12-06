import type { Player, Team } from '../types';
import { getPlayerPhones, normalizePlayerPhones, phoneDedupeKey } from './teamHelpers';

export interface ContactDirectoryEntry {
  name: string;
  phones: string[];
  gender?: string;
}

/**
 * Strips parenthetical notes like "(Mom)" / "(Dad)", punctuation, and extra spaces
 * so "Alex Jordan (Mom)" cleanly matches "Alex Jordan".
 */
export function normalizeMatchName(raw: string): string {
  return String(raw || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-zA-Z0-9\s'-]/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

export function namesMatch(nameA: string, nameB: string): boolean {
  const a = normalizeMatchName(nameA);
  const b = normalizeMatchName(nameB);
  if (!a || !b) return false;
  if (a === b) return true;

  const partsA = a.split(' ');
  const partsB = b.split(' ');
  if (partsA.length >= 2 && partsB.length >= 2) {
    const lastA = partsA[partsA.length - 1];
    const lastB = partsB[partsB.length - 1];
    const firstA = partsA[0];
    const firstB = partsB[0];

    // Exact last name + minor spelling/transposition difference on first name
    // (e.g. "Conner Smith" <-> "Connor Smith")
    if (lastA === lastB && levenshtein(firstA, firstB) <= 2) {
      return true;
    }
    // Exact first name + 1-char typo on last name
    if (firstA === firstB && levenshtein(lastA, lastB) <= 1) {
      return true;
    }
  }

  return false;
}

export function findMatchingContact(
  playerName: string,
  entries: ContactDirectoryEntry[] = []
): ContactDirectoryEntry | null {
  const norm = normalizeMatchName(playerName);
  if (!norm) return null;

  const exact = entries.find((e) => normalizeMatchName(e.name) === norm);
  if (exact) return exact;

  return entries.find((e) => namesMatch(playerName, e.name)) || null;
}

function mergePlayerPhones(existingPhones: string[], incomingPhones: string[]): {
  phones: string[];
  addedCount: number;
} {
  const existingKeys = new Set(existingPhones.map((p) => phoneDedupeKey(p) || p.toLowerCase()));
  const merged = normalizePlayerPhones([...existingPhones, ...incomingPhones]);
  let addedCount = 0;
  for (const phone of merged) {
    const key = phoneDedupeKey(phone) || phone.toLowerCase();
    if (!existingKeys.has(key)) {
      addedCount++;
      existingKeys.add(key);
    }
  }
  return { phones: merged, addedCount };
}

export function extractPhonesFromText(raw: string): string[] {
  const text = String(raw || '').trim();
  if (!text) return [];

  // Split explicit multi-number delimiters first (/, ;, |, middle dot, &, newlines, or commas between numbers)
  const rawSegments = text
    .split(/[\/;|·&\r\n]+|,(?=\s*(?:[^,\d]*\d){7})/)
    .map((s) => s.trim())
    .filter(Boolean);

  const candidates: string[] = [];
  const phonePattern = /(?:\+?1[\s.-]*)?(?:\(\d{3}\)|\d{3})[\s.-]*\d{3}[\s.-]*\d{4}/g;

  for (const segment of rawSegments) {
    const matches = segment.match(phonePattern);
    if (matches && matches.length > 0) {
      candidates.push(...matches);
    } else {
      // Strip common text labels like "Mom:" or "Cell -" before checking digits
      const cleaned = segment.replace(/^[a-zA-Z\s'()]+[:\-–]\s*/, '').trim();
      const digits = cleaned.replace(/\D/g, '');
      if (digits.length >= 7) {
        candidates.push(cleaned);
      }
    }
  }

  return normalizePlayerPhones(candidates);
}

export function applyPhonesToPlayer(player: Player, phones: string[]): Player {
  const normalized = normalizePlayerPhones(phones);
  const rest = { ...player };
  delete rest.parentPhone;
  delete rest.parentPhones;
  if (normalized.length === 0) {
    return rest;
  }
  return {
    ...rest,
    parentPhone: normalized[0],
    ...(normalized.length > 1 ? { parentPhones: normalized } : {})
  };
}

export function mergePhonesIntoTeams(
  teams: Team[],
  entries: ContactDirectoryEntry[] = []
): {
  teams: Team[];
  matchedPlayers: number;
  addedNumbers: number;
} {
  let matchedPlayers = 0;
  let addedNumbers = 0;

  const nextTeams = teams.map((team) => {
    let teamChanged = false;
    const nextPlayers = team.players.map((player) => {
      const contact = findMatchingContact(player.name, entries);
      if (!contact || contact.phones.length === 0) return player;

      const existing = getPlayerPhones(player);
      const { phones, addedCount } = mergePlayerPhones(existing, contact.phones);
      if (addedCount === 0 && (phones.length <= 1 || (player.parentPhones?.length || 0) === phones.length)) {
        return player;
      }

      teamChanged = true;
      matchedPlayers++;
      addedNumbers += addedCount;
      return applyPhonesToPlayer(player, phones);
    });

    return teamChanged ? { ...team, players: nextPlayers } : team;
  });

  return { teams: nextTeams, matchedPlayers, addedNumbers };
}

function parseCsvRow(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function isPhoneHeader(header: string): boolean {
  const h = header.trim().toLowerCase();
  if (!h) return false;
  if (/email|e-mail|mail|address|street|city|state|zip|note|team|division|rating|utr|gender|sex|first|last/.test(h)) {
    return false;
  }
  if (/phone|mobile|cell|tel|sms|number|contact/.test(h)) {
    return !/\bname\b/.test(h);
  }
  return /^(?:parent|guardian|mom|dad|mother|father)(?:\s*#?\d+)?$/.test(h);
}

/**
 * Parses either:
 * 1) Exported contact CSVs: first,last,phone,email,... or Name,Phone 1,Phone 2,...
 *    (groups duplicate player rows, multiple phone columns, and multi-number cells)
 * 2) Simple roster CSVs: Name, M/F, Phone 1, Phone 2 (optional)
 */
export function parseRosterCsv(csvText: string): ContactDirectoryEntry[] {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const firstRow = parseCsvRow(lines[0]).map((c) => c.toLowerCase());
  const firstIdx = firstRow.findIndex((c) => c === 'first' || c === 'first name' || c === 'firstname');
  const lastIdx = firstRow.findIndex((c) => c === 'last' || c === 'last name' || c === 'lastname');
  const nameIdx = firstRow.findIndex((c) => c === 'name' || c === 'player' || c === 'player name');
  const phoneIndices = firstRow
    .map((c, idx) => (isPhoneHeader(c) ? idx : -1))
    .filter((idx) => idx >= 0);
  const genderIdx = firstRow.findIndex((c) => c === 'gender' || c === 'm/f' || c === 'sex');

  const hasStructuredHeader = firstIdx >= 0 || nameIdx >= 0 || phoneIndices.length > 0;
  const startRow = hasStructuredHeader ? 1 : 0;

  const grouped: ContactDirectoryEntry[] = [];

  for (let i = startRow; i < lines.length; i++) {
    const cols = parseCsvRow(lines[i]);
    let rawName = '';
    let rawGender = '';
    let rawPhoneCells: string[] = [];

    if (firstIdx >= 0) {
      const f = (cols[firstIdx] || '').replace(/\([^)]*\)/g, '').trim();
      const l = lastIdx >= 0 ? (cols[lastIdx] || '').replace(/\([^)]*\)/g, '').trim() : '';
      rawName = [f, l].filter(Boolean).join(' ').trim();
      rawPhoneCells = phoneIndices.map((idx) => cols[idx] || '');
      rawGender = genderIdx >= 0 ? cols[genderIdx] || '' : '';
    } else if (hasStructuredHeader && nameIdx >= 0) {
      rawName = (cols[nameIdx] || '').replace(/\([^)]*\)/g, '').trim();
      rawPhoneCells = phoneIndices.map((idx) => cols[idx] || '');
      rawGender = genderIdx >= 0 ? cols[genderIdx] || '' : '';
    } else {
      rawName = (cols[0] || '').replace(/\([^)]*\)/g, '').trim();
      const col1 = (cols[1] || '').trim();
      const col1LooksLikePhone = col1.replace(/\D/g, '').length >= 7;
      if (col1LooksLikePhone) {
        rawGender = '';
        rawPhoneCells = cols.slice(1);
      } else {
        rawGender = col1;
        rawPhoneCells = cols.slice(2);
      }
      if (i === 0 && /^name$/i.test(rawName)) continue;
    }

    if (!rawName) continue;
    const gender = /^f/i.test(rawGender) ? 'F' : /^m/i.test(rawGender) ? 'M' : '';
    const phones = normalizePlayerPhones(rawPhoneCells.flatMap((cell) => extractPhonesFromText(cell)));

    const existing = grouped.find((entry) => namesMatch(entry.name, rawName));
    if (existing) {
      existing.phones = normalizePlayerPhones([...existing.phones, ...phones]);
      if (!existing.gender && gender) existing.gender = gender;
    } else {
      grouped.push({ name: rawName, phones, ...(gender ? { gender } : {}) });
    }
  }

  return grouped;
}
