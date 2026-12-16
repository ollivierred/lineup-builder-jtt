import type {
  ArchivedSeason,
  HomeAway,
  MatchHistoryEntry,
  MatchHistoryPlayerEntry,
  Player,
  Team
} from '../types';
import { formatMatchDateValue, parseMatchDateValue } from './dateUtils';
import { uid } from './storage';
import { archivedSeasonToVirtualTeam, recomputeArchivedSeason } from './teamHelpers';

export interface ParsedTennisLinkCourt {
  format: 'Doubles' | 'Singles' | 'Mixed';
  courtLabel: string;
  ourPlayers: string[];
  ourScore: string;
  oppScore: string;
}

export interface ParsedTennisLinkMatch {
  date: string;
  homeTeam: string;
  awayTeam: string;
  ourTeamSide: 'home' | 'away';
  opponent: string;
  ourTotalGames: string;
  oppTotalGames: string;
  courts: ParsedTennisLinkCourt[];
  sourceLabel?: string;
}

export interface MatchedPlayerSlot {
  rawName: string;
  playerId: string | null;
  matchedName: string | null;
  format: 'Doubles' | 'Singles' | 'Mixed';
  court: string;
  ourScore: string;
  oppScore: string;
}

export interface TennisLinkImportPreview {
  previewId: string;
  sourceLabel: string;
  mode: 'update' | 'add';
  existingMatchId: string | null;
  existingMatchSummary: string | null;
  date: string;
  isoDateKey: string;
  sortTimestamp: number;
  opponent: string;
  homeAway: HomeAway;
  result: '' | 'W' | 'L' | 'T';
  scoreSummary: string;
  slots: MatchedPlayerSlot[];
  unmatchedNames: string[];
  selected: boolean;
}

const TEAM_STOPWORDS = new Set([
  'genesis',
  'merriam',
  'overland',
  'park',
  'op',
  'kc',
  'jtt',
  'hs',
  'team',
  'tennis',
  'club',
  'center',
  'ctr',
  'the',
  'vs',
  'and',
  'of'
]);

function normalizeAlpha(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getDistinctiveTeamTokens(name: string): string[] {
  const all = normalizeAlpha(name).split(' ').filter(Boolean);
  const filtered = all.filter((tok) => !TEAM_STOPWORDS.has(tok) && tok.length >= 2);
  return filtered.length > 0 ? filtered : all;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function parseFlexibleDate(raw: string): { date: Date; hasYear: boolean } | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  // MM/DD/YYYY or M/D/YY
  const slash = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (slash) {
    const mon = parseInt(slash[1], 10);
    const day = parseInt(slash[2], 10);
    let yr = parseInt(slash[3], 10);
    if (yr < 100) yr += 2000;
    const d = new Date(yr, mon - 1, day);
    if (!Number.isNaN(d.getTime()) && d.getMonth() === mon - 1 && d.getDate() === day) {
      return { date: d, hasYear: true };
    }
  }

  // YYYY-MM-DD
  const iso = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    const yr = parseInt(iso[1], 10);
    const mon = parseInt(iso[2], 10);
    const day = parseInt(iso[3], 10);
    const d = new Date(yr, mon - 1, day);
    if (!Number.isNaN(d.getTime()) && d.getMonth() === mon - 1 && d.getDate() === day) {
      return { date: d, hasYear: true };
    }
  }

  const parsed = parseMatchDateValue(trimmed);
  if (parsed) {
    const hasYear = /\b\d{4}\b/.test(trimmed);
    return { date: parsed, hasYear };
  }

  return null;
}

function sameCalendarMatchDate(aStr: string, bStr: string): boolean {
  const a = parseFlexibleDate(aStr);
  const b = parseFlexibleDate(bStr);
  if (!a || !b) {
    return normalizeAlpha(aStr) !== '' && normalizeAlpha(aStr) === normalizeAlpha(bStr);
  }
  if (a.date.getMonth() !== b.date.getMonth() || a.date.getDate() !== b.date.getDate()) {
    return false;
  }
  if (a.hasYear && b.hasYear) {
    return a.date.getFullYear() === b.date.getFullYear();
  }
  return true;
}

export function areTeamNamesSimilar(a: string, b: string): boolean {
  const normA = normalizeAlpha(a);
  const normB = normalizeAlpha(b);
  if (!normA || !normB) return false;
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) return true;

  const tokA = getDistinctiveTeamTokens(a);
  const tokB = getDistinctiveTeamTokens(b);
  const setB = new Set(tokB);
  const shared = tokA.filter((t) => setB.has(t));
  if (shared.length >= 1) return true;

  // Handle combined spacing like "DirtBallers" vs "Dirt Ballers"
  const compactA = tokA.join('');
  const compactB = tokB.join('');
  if (
    compactA.length >= 4 &&
    compactB.length >= 4 &&
    (compactA.includes(compactB) || compactB.includes(compactA))
  ) {
    return true;
  }

  return false;
}

export function matchPlayerNameToRoster(rawName: string, players: Player[]): Player | null {
  const norm = normalizeAlpha(rawName);
  if (!norm || players.length === 0) return null;

  const parts = norm.split(' ').filter(Boolean);
  const first = parts[0] || '';
  const last = parts.length > 1 ? parts[parts.length - 1] : '';

  // 1. Exact normalized full-name match
  const exact = players.find((p) => normalizeAlpha(p.name) === norm);
  if (exact) return exact;

  // 2. First name + last initial match (either direction: "Sam W." <-> "Sam Wilkinson")
  if (first && last) {
    const byFirstAndLastInit = players.filter((p) => {
      const pParts = normalizeAlpha(p.name).split(' ').filter(Boolean);
      if (pParts.length < 2) return false;
      const pFirst = pParts[0];
      const pLast = pParts[pParts.length - 1];
      return pFirst === first && (pLast === last || pLast[0] === last[0]);
    });
    if (byFirstAndLastInit.length === 1) return byFirstAndLastInit[0];
  }

  // 3. Unique first-name match
  if (first.length >= 2) {
    const byFirst = players.filter((p) => {
      const pParts = normalizeAlpha(p.name).split(' ').filter(Boolean);
      return pParts[0] === first;
    });
    if (byFirst.length === 1) return byFirst[0];
  }

  // 4. Unique last-name match
  if (last.length >= 3) {
    const byLast = players.filter((p) => {
      const pParts = normalizeAlpha(p.name).split(' ').filter(Boolean);
      return pParts.length >= 2 && pParts[pParts.length - 1] === last;
    });
    if (byLast.length === 1) return byLast[0];
  }

  // 5. Close fuzzy match (handles minor OCR/spelling typos)
  let bestPlayer: Player | null = null;
  let bestDist = Infinity;
  let tie = false;

  for (const p of players) {
    const pNorm = normalizeAlpha(p.name);
    const dist = levenshtein(norm, pNorm);
    const maxAllowed = Math.min(2, Math.floor(Math.min(norm.length, pNorm.length) / 4));
    if (dist <= maxAllowed) {
      if (dist < bestDist) {
        bestDist = dist;
        bestPlayer = p;
        tie = false;
      } else if (dist === bestDist) {
        tie = true;
      }
    }
  }

  return tie ? null : bestPlayer;
}

function cleanDigits(raw: string): string {
  return String(raw || '').replace(/[^0-9]/g, '').slice(0, 3);
}

function inferResult(ourGames: string, oppGames: string): '' | 'W' | 'L' | 'T' {
  const o = parseInt(ourGames, 10);
  const a = parseInt(oppGames, 10);
  if (Number.isNaN(o) || Number.isNaN(a)) return '';
  if (o > a) return 'W';
  if (o < a) return 'L';
  return 'T';
}

function normalizeCourtFormat(raw: string): 'Doubles' | 'Singles' | 'Mixed' {
  const lower = String(raw || '').toLowerCase();
  if (lower.includes('single')) return 'Singles';
  if (lower.includes('mixed') || lower === 'mx') return 'Mixed';
  return 'Doubles';
}

function normalizeCourtLabel(raw: string, format: 'Doubles' | 'Singles' | 'Mixed'): string {
  const cleaned = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^#\s*(\d+)/, '#$1')
    .replace(/\s*-\s*Scoring Format.*$/i, '')
    .trim();
  return cleaned || format;
}

/**
 * Sum winning/losing games from TennisLink's "Winning Team Score" string.
 * Supports single pro-set ("8 - 7") and multi-set ("6 - 4, 6 - 3") scores.
 */
function parseWinningScoreTotals(rawScore: string): { winGames: number; loseGames: number } | null {
  const matches = Array.from(rawScore.matchAll(/(\d{1,2})\s*[-–]\s*(\d{1,2})/g));
  if (matches.length === 0) return null;
  let winGames = 0;
  let loseGames = 0;
  for (const m of matches) {
    winGames += parseInt(m[1], 10);
    loseGames += parseInt(m[2], 10);
  }
  return { winGames, loseGames };
}

/**
 * Parses one or more copy-pasted USTA TennisLink scorecards offline in the browser.
 */
export function parseTennisLinkText(
  rawText: string,
  teamName: string,
  rosterNames: string[] = []
): ParsedTennisLinkMatch[] {
  const cleanedText = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!cleanedText) return [];

  // Split if multiple scorecards were pasted together
  const chunks = cleanedText
    .split(/(?=Match\s*#\s*\d+\s+in\b)/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const results: ParsedTennisLinkMatch[] = [];
  const fakePlayers: Player[] = rosterNames.map((name, idx) => ({
    id: `r-${idx}`,
    name,
    gender: 'M',
    status: 'in',
    available: true
  }));

  for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
    const chunk = chunks[chunkIdx];
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);

    // 1. Header teams: "Team A [Team ID:...] Vs. Team B [Team ID:...]"
    let homeTeam = '';
    let awayTeam = '';
    const vsMatch = chunk.match(
      /([^\n]+?)\s*(?:\[Team ID:[^\]]*\])?\s+Vs\.\s+([^\n]+?)(?:\s*\[Team ID:[^\]]*\])?(?:\n|$)/i
    );
    if (vsMatch) {
      homeTeam = vsMatch[1].replace(/\*+$/, '').trim();
      awayTeam = vsMatch[2].replace(/\*+$/, '').trim();
    }

    // Check column header asterisk (*) to confirm which team is Home
    const starHeaderMatch = chunk.match(/Winner\s+([^\n\t]+?)\*\s+/i);
    if (starHeaderMatch && homeTeam && awayTeam) {
      const starredName = starHeaderMatch[1].trim();
      if (areTeamNamesSimilar(starredName, awayTeam) && !areTeamNamesSimilar(starredName, homeTeam)) {
        const tmp = homeTeam;
        homeTeam = awayTeam;
        awayTeam = tmp;
      }
    }

    // 2. Date
    const playedDateMatch = chunk.match(/Date Match Played\s*:\s*([0-9]{1,2}\/[0-9]{1,2}\/[0-9]{2,4})/i);
    const schedDateMatch = chunk.match(/Date Scheduled\s*:\s*([0-9]{1,2}\/[0-9]{1,2}\/[0-9]{2,4})/i);
    const rawDate = playedDateMatch?.[1] || schedDateMatch?.[1] || '';
    const parsedDate = parseFlexibleDate(rawDate);
    const isoDate = parsedDate
      ? `${parsedDate.date.getFullYear()}-${String(parsedDate.date.getMonth() + 1).padStart(2, '0')}-${String(
          parsedDate.date.getDate()
        ).padStart(2, '0')}`
      : rawDate;

    // 3. Determine ourTeamSide
    let ourTeamSide: 'home' | 'away' = 'home';
    const homeMatchesTeam = teamName && homeTeam ? areTeamNamesSimilar(homeTeam, teamName) : false;
    const awayMatchesTeam = teamName && awayTeam ? areTeamNamesSimilar(awayTeam, teamName) : false;
    if (awayMatchesTeam && !homeMatchesTeam) {
      ourTeamSide = 'away';
    } else if (homeMatchesTeam && !awayMatchesTeam) {
      ourTeamSide = 'home';
    }

    const ourTeamFullName = ourTeamSide === 'home' ? homeTeam : awayTeam;
    const opponent = (ourTeamSide === 'home' ? awayTeam : homeTeam) || 'Opponent';

    // 4. Parse court blocks
    const courtHeaderRe = /^#\s*(\d+)\s+(Singles|Doubles|Mixed)\b/i;
    const courtIndices: number[] = [];
    lines.forEach((line, idx) => {
      if (courtHeaderRe.test(line)) courtIndices.push(idx);
    });

    const totalScoreStartIdx = lines.findIndex((l) => /^Total Team Score\s*:/i.test(l));
    const courts: ParsedTennisLinkCourt[] = [];

    for (let i = 0; i < courtIndices.length; i++) {
      const startIdx = courtIndices[i];
      const endIdx =
        i + 1 < courtIndices.length
          ? courtIndices[i + 1]
          : totalScoreStartIdx > startIdx
            ? totalScoreStartIdx
            : lines.length;

      const headerLine = lines[startIdx];
      const hdrMatch = headerLine.match(courtHeaderRe);
      if (!hdrMatch) continue;
      const courtNum = hdrMatch[1];
      const format = normalizeCourtFormat(hdrMatch[2]);
      const courtLabel = `#${courtNum} ${format}`;
      const blockLines = lines.slice(startIdx + 1, endIdx);
      const blockText = blockLines.join('\n');

      // Determine court winner
      let winnerSide: 'home' | 'away' | 'unknown' = 'unknown';
      const winnerMatch = blockText.match(/([^\t\n]+?)\s+is the Winner/i);
      if (winnerMatch) {
        const winnerName = winnerMatch[1].replace(/^#.*\n/, '').trim();
        const winHome = homeTeam && areTeamNamesSimilar(winnerName, homeTeam);
        const winAway = awayTeam && areTeamNamesSimilar(winnerName, awayTeam);
        if (winHome && !winAway) winnerSide = 'home';
        else if (winAway && !winHome) winnerSide = 'away';
        else if (ourTeamFullName && areTeamNamesSimilar(winnerName, ourTeamFullName)) {
          winnerSide = ourTeamSide;
        } else {
          winnerSide = ourTeamSide === 'home' ? 'away' : 'home';
        }
      }

      // Extract Winning Team Score
      const scoreMatch = blockText.match(
        /(\d{1,2}\s*[-–]\s*\d{1,2}(?:\s*,\s*\d{1,2}\s*[-–]\s*\d{1,2})*)/
      );
      let ourScore = '';
      let oppScore = '';
      if (scoreMatch) {
        const totals = parseWinningScoreTotals(scoreMatch[1]);
        if (totals) {
          if (winnerSide === ourTeamSide) {
            ourScore = String(totals.winGames);
            oppScore = String(totals.loseGames);
          } else if (winnerSide !== 'unknown') {
            ourScore = String(totals.loseGames);
            oppScore = String(totals.winGames);
          } else {
            ourScore = String(totals.winGames);
            oppScore = String(totals.loseGames);
          }
        }
      }

      // Extract player names for our side
      const ourPlayers: string[] = [];
      const tabRows = blockLines.filter((l) => l.includes('\t'));
      if (tabRows.length > 0) {
        // Tab-delimited copy from TennisLink HTML table
        // Typical columns: [Winner, HomePlayer, Award, AwayPlayer, Award, Score, Result]
        for (const row of tabRows) {
          const cols = row.split('\t').map((c) => c.trim());
          // Remove status/score tokens from consideration
          const candidateNames = cols.filter(
            (c) =>
              c &&
              !/is the winner/i.test(c) &&
              !/^(completed|default|retired|walkover)$/i.test(c) &&
              !/^\d{1,2}\s*[-–]\s*\d{1,2}/.test(c)
          );
          if (candidateNames.length >= 2) {
            const picked = ourTeamSide === 'home' ? candidateNames[0] : candidateNames[1];
            if (picked && !ourPlayers.includes(picked)) ourPlayers.push(picked);
          } else if (candidateNames.length === 1 && fakePlayers.length > 0) {
            if (matchPlayerNameToRoster(candidateNames[0], fakePlayers)) {
              if (!ourPlayers.includes(candidateNames[0])) ourPlayers.push(candidateNames[0]);
            }
          }
        }
      }

      // Fallback: find any roster names appearing in this court block
      if (ourPlayers.length === 0 && fakePlayers.length > 0) {
        const strippedBlock = blockText
          .replace(/[^\n]*is the Winner/gi, ' ')
          .replace(/\b(Completed|Default|Retired|Walkover)\b/gi, ' ')
          .replace(/\d{1,2}\s*[-–]\s*\d{1,2}/g, ' ');

        const normBlock = ` ${normalizeAlpha(strippedBlock)} `;
        for (const p of fakePlayers) {
          const normP = normalizeAlpha(p.name);
          if (normP && normBlock.includes(` ${normP} `)) {
            if (!ourPlayers.includes(p.name)) ourPlayers.push(p.name);
          }
        }
      }

      courts.push({
        format,
        courtLabel,
        ourPlayers,
        ourScore,
        oppScore
      });
    }

    // 5. Total Team Score -> Games row
    let ourTotalGames = '';
    let oppTotalGames = '';
    if (totalScoreStartIdx >= 0) {
      const totalBlock = lines.slice(totalScoreStartIdx).join('\n');
      const gamesMatch = totalBlock.match(/Games\s+(\d{1,3})\s+(\d{1,3})/i);
      if (gamesMatch) {
        const col1 = gamesMatch[1];
        const col2 = gamesMatch[2];
        ourTotalGames = ourTeamSide === 'home' ? col1 : col2;
        oppTotalGames = ourTeamSide === 'home' ? col2 : col1;
      }
    }

    if ((!ourTotalGames || !oppTotalGames) && courts.length > 0) {
      let ourSum = 0;
      let oppSum = 0;
      let counted = 0;
      for (const c of courts) {
        const o = parseInt(c.ourScore, 10);
        const a = parseInt(c.oppScore, 10);
        if (!Number.isNaN(o) && !Number.isNaN(a)) {
          ourSum += o;
          oppSum += a;
          counted += 1;
        }
      }
      if (counted > 0) {
        ourTotalGames = String(ourSum);
        oppTotalGames = String(oppSum);
      }
    }

    if (courts.length > 0 || (homeTeam && awayTeam)) {
      results.push({
        date: isoDate,
        homeTeam,
        awayTeam,
        ourTeamSide,
        opponent,
        ourTotalGames,
        oppTotalGames,
        courts,
        sourceLabel: chunks.length > 1 ? `Pasted Scorecard ${chunkIdx + 1}` : 'Pasted Scorecard'
      });
    }
  }

  return results;
}

function findMatchingExistingHistory(
  team: Team,
  dateStr: string,
  opponent: string
): MatchHistoryEntry | null {
  const sameDateMatches = team.history.filter((m) => sameCalendarMatchDate(m.date, dateStr));
  if (sameDateMatches.length === 0) return null;

  // Prefer match with similar opponent name
  const opponentMatch = sameDateMatches.find((m) => areTeamNamesSimilar(m.opponent, opponent));
  if (opponentMatch) return opponentMatch;

  // If only one logged match exists on that exact date and its opponent is blank/placeholder
  // or accidentally recorded as our own team name from a prior flipped import
  if (sameDateMatches.length === 1) {
    const only = sameDateMatches[0];
    const oppNorm = normalizeAlpha(only.opponent);
    if (
      !oppNorm ||
      oppNorm === 'opponent' ||
      oppNorm === 'tbd' ||
      (team.name && areTeamNamesSimilar(only.opponent, team.name))
    ) {
      return only;
    }
  }

  return null;
}

export function buildTennisLinkImportPreviews(
  parsedMatches: ParsedTennisLinkMatch[],
  team: Team
): TennisLinkImportPreview[] {
  const seenKeys = new Set<string>();
  const previews: TennisLinkImportPreview[] = [];

  for (let idx = 0; idx < parsedMatches.length; idx++) {
    const pm = parsedMatches[idx];
    const parsedDate = parseFlexibleDate(pm.date);
    const formattedDate = parsedDate ? formatMatchDateValue(parsedDate.date) : pm.date || 'Match Day';
    const isoDateKey = parsedDate
      ? `${parsedDate.date.getFullYear()}-${String(parsedDate.date.getMonth() + 1).padStart(2, '0')}-${String(
          parsedDate.date.getDate()
        ).padStart(2, '0')}`
      : normalizeAlpha(formattedDate);
    const sortTimestamp = parsedDate ? parsedDate.date.getTime() : 0;

    const dedupeKey = `${isoDateKey}|${getDistinctiveTeamTokens(pm.opponent).join('-')}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const homeAway: HomeAway = pm.ourTeamSide === 'away' ? 'Away' : 'Home';

    const slots: MatchedPlayerSlot[] = [];
    const unmatchedSet = new Set<string>();

    for (const court of pm.courts || []) {
      const fmt = normalizeCourtFormat(court.format || court.courtLabel);
      const label = normalizeCourtLabel(court.courtLabel, fmt);
      const ourScore = cleanDigits(court.ourScore);
      const oppScore = cleanDigits(court.oppScore);

      for (const rawPlayerName of court.ourPlayers || []) {
        const trimmedName = String(rawPlayerName || '').trim();
        if (!trimmedName) continue;
        const matched = matchPlayerNameToRoster(trimmedName, team.players);
        if (!matched) unmatchedSet.add(trimmedName);
        slots.push({
          rawName: trimmedName,
          playerId: matched ? matched.id : null,
          matchedName: matched ? matched.name : null,
          format: fmt,
          court: label,
          ourScore,
          oppScore
        });
      }
    }

    let ourGames = cleanDigits(pm.ourTotalGames);
    let oppGames = cleanDigits(pm.oppTotalGames);
    if (pm.courts && pm.courts.length > 0) {
      let oSum = 0;
      let aSum = 0;
      let counted = 0;
      for (const c of pm.courts) {
        const o = parseInt(cleanDigits(c.ourScore), 10);
        const a = parseInt(cleanDigits(c.oppScore), 10);
        if (!Number.isNaN(o) && !Number.isNaN(a)) {
          oSum += o;
          aSum += a;
          counted += 1;
        }
      }
      if (counted === pm.courts.length) {
        ourGames = String(oSum);
        oppGames = String(aSum);
      } else if ((!ourGames || !oppGames) && counted > 0) {
        ourGames = String(oSum);
        oppGames = String(aSum);
      }
    }

    const scoreSummary = ourGames && oppGames ? `${ourGames}-${oppGames}` : '';
    const result = inferResult(ourGames, oppGames);

    const existing = findMatchingExistingHistory(team, pm.date || formattedDate, pm.opponent);

    previews.push({
      previewId: uid('imp'),
      sourceLabel: pm.sourceLabel || `Scorecard ${idx + 1}`,
      mode: existing ? 'update' : 'add',
      existingMatchId: existing ? existing.id : null,
      existingMatchSummary: existing
        ? `${existing.date || 'Match Day'} · vs ${existing.opponent || 'Opponent'}`
        : null,
      date: formattedDate,
      isoDateKey,
      sortTimestamp,
      opponent: pm.opponent || 'Opponent',
      homeAway,
      result,
      scoreSummary,
      slots,
      unmatchedNames: Array.from(unmatchedSet),
      selected: true
    });
  }

  // Sort previews newest first
  previews.sort((a, b) => b.sortTimestamp - a.sortTimestamp);
  return previews;
}

export function applyTennisLinkImport(
  team: Team,
  previews: TennisLinkImportPreview[]
): { team: Team; updatedCount: number; addedCount: number } {
  const approved = previews.filter((p) => p.selected);
  if (approved.length === 0) {
    return { team, updatedCount: 0, addedCount: 0 };
  }

  let nextHistory = [...team.history];
  let updatedCount = 0;
  let addedCount = 0;

  for (const item of approved) {
    const entries: MatchHistoryPlayerEntry[] = item.slots
      .filter((s): s is MatchedPlayerSlot & { playerId: string } => Boolean(s.playerId))
      .map((s) => ({
        playerId: s.playerId,
        format: s.format,
        ...(s.court ? { court: s.court } : {}),
        ...(s.ourScore ? { ourScore: s.ourScore } : {}),
        ...(s.oppScore ? { oppScore: s.oppScore } : {})
      }));

    const playedIds = Array.from(new Set(entries.map((e) => e.playerId)));

    if (item.mode === 'update' && item.existingMatchId) {
      const idx = nextHistory.findIndex((m) => m.id === item.existingMatchId);
      if (idx >= 0) {
        const existing = nextHistory[idx];
        const mergedAvail = Array.from(
          new Set([...(existing.availablePlayerIds || []), ...playedIds])
        );
        const existingOppIsSelf =
          Boolean(team.name) &&
          Boolean(existing.opponent) &&
          areTeamNamesSimilar(existing.opponent, team.name) &&
          !areTeamNamesSimilar(item.opponent, team.name);
        const keepExistingOpp =
          !existingOppIsSelf &&
          existing.opponent &&
          existing.opponent.trim() !== '' &&
          existing.opponent.trim().toLowerCase() !== 'opponent';

        nextHistory[idx] = {
          ...existing,
          date: existing.date || item.date,
          opponent: keepExistingOpp ? existing.opponent : item.opponent,
          homeAway: item.homeAway,
          result: item.result || existing.result,
          scoreSummary: item.scoreSummary || existing.scoreSummary,
          entries: entries.length > 0 ? entries : existing.entries,
          availablePlayerIds: mergedAvail
        };
        updatedCount += 1;
        continue;
      }
    }

    const newEntry: MatchHistoryEntry = {
      id: uid('mh'),
      date: item.date,
      opponent: item.opponent,
      homeAway: item.homeAway,
      result: item.result,
      scoreSummary: item.scoreSummary,
      entries,
      availablePlayerIds: playedIds
    };
    nextHistory.push(newEntry);
    addedCount += 1;
  }

  // Sort chronologically newest-first when dates are parseable, keeping relative order otherwise
  nextHistory = nextHistory
    .map((m, idx) => {
      const parsed = parseFlexibleDate(m.date);
      return { m, idx, ts: parsed ? parsed.date.getTime() : null };
    })
    .sort((a, b) => {
      if (a.ts !== null && b.ts !== null && a.ts !== b.ts) {
        return b.ts - a.ts;
      }
      return a.idx - b.idx;
    })
    .map((item) => item.m);

  return {
    team: {
      ...team,
      history: nextHistory
    },
    updatedCount,
    addedCount
  };
}

export function applyTennisLinkImportToArchivedSeason(
  season: ArchivedSeason,
  previews: TennisLinkImportPreview[]
): { season: ArchivedSeason; updatedCount: number; addedCount: number } {
  const approved = previews.filter((p) => p.selected);
  if (approved.length === 0) {
    return { season, updatedCount: 0, addedCount: 0 };
  }

  // Track existing archived players + auto-created players by normalized & fuzzy name
  const createdByNorm = new Map<string, { id: string; name: string }>();
  const knownVirtualPlayers: Player[] = [];
  const extraPlayers: Array<{ id: string; name: string }> = [];

  (season.playerSummaries || []).forEach((p) => {
    const norm = normalizeAlpha(p.name);
    if (norm && p.playerId) {
      createdByNorm.set(norm, { id: p.playerId, name: p.name });
      knownVirtualPlayers.push({
        id: p.playerId,
        name: p.name,
        gender: 'M',
        status: 'pending',
        available: false
      });
    }
  });

  const resolvedPreviews: TennisLinkImportPreview[] = previews.map((preview) => {
    if (!preview.selected) return preview;
    const nextSlots = preview.slots.map((slot) => {
      if (slot.playerId) return slot;
      const cleanName = String(slot.rawName || '').trim();
      if (!cleanName) return slot;
      const norm = normalizeAlpha(cleanName) || cleanName.toLowerCase();
      let existing = createdByNorm.get(norm);
      if (!existing && knownVirtualPlayers.length > 0) {
        const fuzzy = matchPlayerNameToRoster(cleanName, knownVirtualPlayers);
        if (fuzzy) {
          existing = { id: fuzzy.id, name: fuzzy.name };
        }
      }
      if (!existing) {
        existing = { id: uid('p'), name: cleanName };
        createdByNorm.set(norm, existing);
        extraPlayers.push(existing);
        knownVirtualPlayers.push({
          id: existing.id,
          name: existing.name,
          gender: 'M',
          status: 'pending',
          available: false
        });
      }
      return {
        ...slot,
        playerId: existing.id,
        matchedName: existing.name
      };
    });
    return {
      ...preview,
      slots: nextSlots,
      unmatchedNames: []
    };
  });

  const virtualTeam = archivedSeasonToVirtualTeam(season);
  const { team: updatedTeam, updatedCount, addedCount } = applyTennisLinkImport(
    virtualTeam,
    resolvedPreviews
  );

  const nextSeason = recomputeArchivedSeason(
    {
      ...season,
      matches: updatedTeam.history
    },
    extraPlayers
  );

  return {
    season: nextSeason,
    updatedCount,
    addedCount
  };
}
