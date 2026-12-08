import type { HomeAway, MatchInfo, ScheduledMatch } from '../types';
import { uid } from './storage';

const WEEKDAY_PREFIX_RE = /^(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat),?\s+/i;

const splitScheduleRow = (line: string): string[] => {
  if (line.includes('\t')) {
    return line
      .split('\t')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (line.includes('|')) {
    return line
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  // Protect weekday commas like "Sun, Dec 20" before splitting by comma
  const protectedLine = line.replace(
    /\b(Sun|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat),\s*/gi,
    '$1__COMMA__ '
  );
  return protectedLine
    .split(',')
    .map((s) => s.replace(/__COMMA__/g, ',').trim())
    .filter(Boolean);
};

export interface ScheduleTimeDefaults {
  checkInTime?: string;
  doublesTime?: string;
  singlesTime?: string;
}

/**
 * Parses coach-pasted schedule lines into upcoming ScheduledMatch entries.
 * Supports tab, pipe (|), or comma-separated lines such as:
 *   "Sun, Dec 20 | Blue Valley | KCRC | Home"
 *   "12/20, @ Oakridge, Metro Park"
 *   "Dec 27, Summit South, Westside Racquet, Away"
 */
export const parseScheduleLines = (
  rawText: string,
  defaults?: ScheduleTimeDefaults
): ScheduledMatch[] => {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const out: ScheduledMatch[] = [];

  for (const line of lines) {
    // Skip obvious CSV header lines
    if (/^date\b/i.test(line) && /opponent/i.test(line)) continue;

    const parts = splitScheduleRow(line);
    if (parts.length === 0) continue;

    let homeAway: HomeAway = 'Home';
    const remaining: string[] = [];

    for (const part of parts) {
      const lower = part.toLowerCase();
      if (lower === 'home' || lower === 'h') {
        homeAway = 'Home';
        continue;
      }
      if (lower === 'away' || lower === 'a') {
        homeAway = 'Away';
        continue;
      }
      remaining.push(part);
    }

    if (remaining.length === 0) continue;

    let date = '';
    let opponent = '';
    let location = '';

    if (remaining.length === 1) {
      opponent = remaining[0];
    } else {
      date = remaining[0];
      opponent = remaining[1];
      location = remaining.slice(2).join(', ');
    }

    // Handle "@ Opponent" -> Away, "vs Opponent" -> strip prefix
    if (/^@\s*/.test(opponent)) {
      homeAway = 'Away';
      opponent = opponent.replace(/^@\s*/, '').trim();
    } else if (/^vs\.?\s+/i.test(opponent)) {
      opponent = opponent.replace(/^vs\.?\s+/i, '').trim();
    }

    // Also allow "Date - vs Opponent" when pasted as a single column
    if (!date && /\s+[-–—]\s+/.test(opponent)) {
      const [lhs, ...rhs] = opponent.split(/\s+[-–—]\s+/);
      if (lhs && rhs.length > 0 && (WEEKDAY_PREFIX_RE.test(lhs) || /\d/.test(lhs))) {
        date = lhs.trim();
        opponent = rhs.join(' - ').replace(/^vs\.?\s+/i, '').trim();
      }
    }

    if (!date && !opponent) continue;

    const checkInTime = defaults?.checkInTime?.trim() || '';
    const doublesTime = defaults?.doublesTime?.trim() || '';
    const singlesTime = defaults?.singlesTime?.trim() || '';

    out.push({
      id: uid('sched'),
      date: date.slice(0, 64),
      opponent: opponent.slice(0, 120),
      location: location.slice(0, 160),
      homeAway,
      ...(checkInTime ? { checkInTime: checkInTime.slice(0, 40) } : {}),
      ...(doublesTime ? { doublesTime: doublesTime.slice(0, 40) } : {}),
      ...(singlesTime ? { singlesTime: singlesTime.slice(0, 40) } : {})
    });

    if (out.length >= 50) break;
  }

  return out;
};

export const applyScheduledMatchToInfo = (
  current: MatchInfo,
  scheduled: ScheduledMatch
): MatchInfo => ({
  date: scheduled.date,
  opponent: scheduled.opponent,
  location: scheduled.location,
  homeAway: scheduled.homeAway === 'Away' ? 'Away' : 'Home',
  checkInTime: scheduled.checkInTime?.trim() || current.checkInTime || '',
  doublesTime: scheduled.doublesTime?.trim() || current.doublesTime || '',
  singlesTime: scheduled.singlesTime?.trim() || current.singlesTime || '',
  locked: false,
  lineupLocked: false
});
