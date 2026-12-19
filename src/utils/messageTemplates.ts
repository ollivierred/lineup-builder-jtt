import type { Team } from "../types";
import { formatCourtMatchup } from "./courtEngine";
import {
  getTeamCoverageMetrics,
  getUnassignedAvailablePlayers,
  isTeamInPracticeMode
} from "./teamMetrics";

export const formatTeamLineupBlock = (team: Team): string => {
  const m = team.matchInfo;
  const metrics = getTeamCoverageMetrics(team);

  let firstHrCourts = team.courts.filter((c) => c.timeSlot === '1st Hr');
  let secondHrCourts = team.courts.filter((c) => c.timeSlot === '2nd Hr');

  // If 3 players (split-hour playable) are checked IN while courts are still stacked as 2D + 2S,
  // pair 1 Doubles + 1 Singles per hour so the time headings reflect Doubles/Singles.
  if (metrics.isSplitHourPlayable) {
    const w1HasDoublesOnly =
      firstHrCourts.length >= 2 && firstHrCourts.every((c) => c.type !== 'Singles');
    const w2HasSinglesOnly =
      secondHrCourts.length >= 1 && secondHrCourts.every((c) => c.type === 'Singles');
    const w2HasDoublesOnly =
      secondHrCourts.length >= 2 && secondHrCourts.every((c) => c.type !== 'Singles');
    const w1HasSinglesOnly =
      firstHrCourts.length >= 1 && firstHrCourts.every((c) => c.type === 'Singles');

    if (w1HasDoublesOnly && w2HasSinglesOnly) {
      const movedDoubles = firstHrCourts[firstHrCourts.length - 1];
      const movedSingles = secondHrCourts[0];
      firstHrCourts = [...firstHrCourts.slice(0, -1), movedSingles];
      secondHrCourts = [movedDoubles, ...secondHrCourts.slice(1)];
    } else if (w2HasDoublesOnly && w1HasSinglesOnly) {
      const movedDoubles = secondHrCourts[secondHrCourts.length - 1];
      const movedSingles = firstHrCourts[0];
      secondHrCourts = [...secondHrCourts.slice(0, -1), movedSingles];
      firstHrCourts = [movedDoubles, ...firstHrCourts.slice(1)];
    }
  }

  const formatCounters: Record<string, number> = {};

  const formatWaveSection = (timeVal: string, courts: Team['courts']) => {
    if (courts.length === 0) return '';
    const timeStr = (timeVal || '').trim() || 'TBD';
    const hasDoubles = courts.some((c) => c.type !== 'Singles');
    const hasSingles = courts.some((c) => c.type === 'Singles');
    const isMixedWave = hasDoubles && hasSingles;
    const headerLabel = isMixedWave ? 'Doubles/Singles' : hasDoubles ? 'Doubles' : 'Singles';

    const orderedWaveCourts = isMixedWave
      ? [...courts].sort((a, b) => (a.type === 'Singles' ? 1 : 0) - (b.type === 'Singles' ? 1 : 0))
      : courts;

    const rows = orderedWaveCourts
      .map((c, idx) => {
        const playersText = c.isDefaulted
          ? 'Default'
          : formatCourtMatchup(team, c, 'Open').fullText;
        if (!isMixedWave) {
          return `#${idx + 1}. ${playersText}`;
        }
        const typeCode = c.type === 'Singles' ? 'S' : c.type === 'Mixed' ? 'M' : 'D';
        formatCounters[typeCode] = (formatCounters[typeCode] || 0) + 1;
        return `#${formatCounters[typeCode]}${typeCode}. ${playersText}`;
      })
      .join('\n');
    return `${timeStr} - ${headerLabel}\n${rows}`;
  };

  return [
    formatWaveSection(m.doublesTime, firstHrCourts),
    formatWaveSection(m.singlesTime, secondHrCourts)
  ]
    .filter(Boolean)
    .join('\n\n');
};

export const hasRsvpLinkTag = (tpl: string): boolean =>
  /\[RSVP(?:\s+Link)?\]|\{RsvpLink\}/i.test(String(tpl || ''));

const parseSimpleClockMins = (raw?: string | null): number | null => {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const m = clean.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let hours = parseInt(m[1], 10);
  const mins = m[2] ? parseInt(m[2], 10) : 0;
  if (Number.isNaN(hours) || Number.isNaN(mins) || mins < 0 || mins > 59) return null;
  const suffix = (m[3] || '').toLowerCase();
  if (suffix === 'pm') {
    if (hours < 1 || hours > 12) return null;
    if (hours !== 12) hours += 12;
  } else if (suffix === 'am') {
    if (hours < 1 || hours > 12) return null;
    if (hours === 12) hours = 0;
  } else {
    if (hours < 0 || hours > 23) return null;
    if (hours >= 1 && hours <= 7) hours += 12;
  }
  return hours * 60 + mins;
};

const formatSimpleClockMins = (totalMins: number): string => {
  const normalized = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const hours12 = hours24 % 12 || 12;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  return `${hours12}:${String(mins).padStart(2, '0')} ${suffix}`;
};

const extractSimpleStartClock = (raw?: string | null): string => {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const direct = parseSimpleClockMins(clean);
  if (direct != null) return formatSimpleClockMins(direct);
  const rangeMatch = clean.match(/^(\d{1,2}(?::\d{2})?)\s*(am|pm)?\s*[-–—]\s*\d{1,2}(?::\d{2})?\s*(am|pm)?$/i);
  if (rangeMatch) {
    const startCandidate = `${rangeMatch[1]}${rangeMatch[2] || rangeMatch[3] ? ` ${rangeMatch[2] || rangeMatch[3]}` : ''}`;
    const mins = parseSimpleClockMins(startCandidate);
    if (mins != null) return formatSimpleClockMins(mins);
  }
  return '';
};

const formatSimpleTimeRange = (start?: string | null, end?: string | null): string => {
  const sClean = String(start || '').trim();
  const eClean = String(end || '').trim();
  if (!sClean && !eClean) return '';
  if (!eClean) return sClean;
  if (!sClean) return eClean;
  const sMins = parseSimpleClockMins(sClean);
  const eMins = parseSimpleClockMins(eClean);
  if (sMins != null && eMins != null) {
    const sFmt = formatSimpleClockMins(sMins);
    const eFmt = formatSimpleClockMins(eMins);
    if (sFmt.slice(-2) === eFmt.slice(-2)) {
      return `${sFmt.slice(0, -3)} - ${eFmt}`;
    }
    return `${sFmt} - ${eFmt}`;
  }
  return `${sClean} - ${eClean}`;
};

const parseSimpleWarmupEndMins = (raw?: string | null): number | null => {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const rangeMatch = clean.match(
    /^\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*[-–—]\s*(\d{1,2}(?::\d{2})?)\s*(am|pm)?$/i
  );
  if (!rangeMatch) return null;
  const endCandidate = `${rangeMatch[1]}${rangeMatch[2] ? ` ${rangeMatch[2]}` : ''}`;
  return parseSimpleClockMins(endCandidate);
};

const parseSimpleWarmupDurMins = (raw?: string | null): number | null => {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const durMatch = clean.match(/^(\d{1,3})\s*(?:m|min|mins|minute|minutes)$/i);
  if (!durMatch) return null;
  const mins = parseInt(durMatch[1], 10);
  return !Number.isNaN(mins) && mins >= 0 && mins <= 120 ? mins : null;
};

const resolveMatchplayTemplateTimes = (
  team: Team
): {
  start: string;
  end: string;
  roundCount: 1 | 2 | 3;
  roundDurationMinutes: number;
  timeWindow: string;
  warmup: string;
  r1: string;
  r2: string;
  r3: string;
} => {
  const m = team.matchInfo;
  const ciUpper = (m.checkInTime || '').trim().toUpperCase();
  const dtUpper = (m.doublesTime || '').trim().toUpperCase();
  const stUpper = (m.singlesTime || '').trim().toUpperCase();
  const isLegacyDefault =
    (ciUpper === '3:45 PM' && dtUpper === '4:00 PM' && stUpper === '5:00 PM') || ciUpper === '2:45 PM';
  const roundCount: 1 | 2 | 3 = m.roundCount === 1 ? 1 : m.roundCount === 2 ? 2 : 3;

  const warmup = isLegacyDefault ? '3:00 PM' : (m.checkInTime || '').trim();
  const r1 = isLegacyDefault ? '3:30 PM' : (m.doublesTime || '').trim() || '3:30 PM';
  const r2 = isLegacyDefault ? '4:00 PM' : (m.singlesTime || '').trim() || '4:00 PM';

  const explicitR3 = isLegacyDefault
    ? ''
    : team.courts
        .find((c) => c.timeSlot === '3rd Hr' && typeof c.roundTime === 'string' && c.roundTime.trim())
        ?.roundTime?.trim() || '';

  const r1Mins = parseSimpleClockMins(r1);
  const r2Mins = parseSimpleClockMins(r2);
  let gap = 30;
  if (r1Mins != null && r2Mins != null) {
    const diff = r2Mins - r1Mins;
    if (diff >= 15 && diff <= 90) gap = diff;
  }

  let finalR1 = r1;
  let finalR2 = r2;
  let finalR3 = explicitR3 || (r2Mins != null ? formatSimpleClockMins(r2Mins + gap) : '4:30 PM');

  const explicitStart = (m.startTime || '').trim();
  const explicitEnd = (m.endTime || '').trim();
  const explicitStartMins = parseSimpleClockMins(explicitStart);
  const explicitEndMins = parseSimpleClockMins(explicitEnd);
  const warmupRangeEndMins = parseSimpleWarmupEndMins(warmup);
  const warmupDurationMins = parseSimpleWarmupDurMins(warmup);

  const legacyLastRoundTime = roundCount === 1 ? finalR1 : roundCount === 2 ? finalR2 : finalR3;
  const legacyLastRoundMins = parseSimpleClockMins(legacyLastRoundTime);
  const fallbackStart = extractSimpleStartClock(warmup) || extractSimpleStartClock(finalR1) || '3:00 PM';
  const fallbackEnd = legacyLastRoundMins != null ? formatSimpleClockMins(legacyLastRoundMins + gap) : '5:00 PM';

  const effectiveStartMins = explicitStartMins ?? parseSimpleClockMins(fallbackStart);
  const effectiveEndMins = explicitEndMins ?? parseSimpleClockMins(fallbackEnd);

  let roundDurationMinutes = gap;

  const shouldAutoDeriveRounds =
    (explicitStartMins != null || explicitEndMins != null) &&
    effectiveStartMins != null &&
    effectiveEndMins != null &&
    effectiveEndMins > effectiveStartMins;

  if (shouldAutoDeriveRounds) {
    const totalMins = effectiveEndMins - effectiveStartMins;
    let playStartMins = effectiveStartMins;
    if (
      warmupRangeEndMins != null &&
      warmupRangeEndMins > effectiveStartMins &&
      warmupRangeEndMins < effectiveEndMins
    ) {
      playStartMins = warmupRangeEndMins;
    } else if (
      warmupDurationMins != null &&
      effectiveStartMins + warmupDurationMins < effectiveEndMins
    ) {
      playStartMins = effectiveStartMins + warmupDurationMins;
    } else if (warmup) {
      const defaultOffset = totalMins >= 90 ? 30 : totalMins >= 45 ? 15 : 0;
      playStartMins = effectiveStartMins + defaultOffset;
    }
    const playSpan = Math.max(15, effectiveEndMins - playStartMins);
    const exactPerRound = playSpan / roundCount;
    const roundStep =
      playSpan % roundCount === 0
        ? Math.max(10, exactPerRound)
        : Math.max(10, Math.floor(exactPerRound / 5) * 5);
    roundDurationMinutes = roundStep;
    finalR1 = formatSimpleClockMins(playStartMins);
    finalR2 = formatSimpleClockMins(playStartMins + roundStep);
    finalR3 = formatSimpleClockMins(playStartMins + roundStep * 2);
  }

  const start = explicitStart || fallbackStart;
  const end = explicitEnd || fallbackEnd;
  const timeWindow = formatSimpleTimeRange(start, end);

  return {
    start,
    end,
    roundCount,
    roundDurationMinutes,
    timeWindow,
    warmup,
    r1: finalR1,
    r2: finalR2,
    r3: finalR3
  };
};

export const applyTemplateTags = (tpl: string, team: Team, rsvpUrl?: string): string => {
  const m = team.matchInfo;
  const isPractice = isTeamInPracticeMode(team);
  const pendingPlayers = team.players.filter((p) => p.status === 'pending');
  const pending = pendingPlayers.map((p) => p.name).join('\n') || 'None';
  const subPlayers = getUnassignedAvailablePlayers(team);
  const subs = subPlayers.map((p) => p.name).join('\n') || 'None';
  const cleanRsvpUrl = (rsvpUrl || '').trim();
  const cleanLocation = (m.location || '').trim();
  const mpTimes = resolveMatchplayTemplateTimes(team);
  const activeRoundParts = [
    `R1 ${mpTimes.r1}`,
    ...(mpTimes.roundCount >= 2 ? [`R2 ${mpTimes.r2}`] : []),
    ...(mpTimes.roundCount >= 3 ? [`R3 ${mpTimes.r3}`] : [])
  ];
  const roundsSummary = activeRoundParts.join(' · ');
  const scheduleSummary = [
    ...(mpTimes.warmup ? [`${mpTimes.warmup} Warmup`] : []),
    ...activeRoundParts
  ].join(', ');

  let text = String(tpl || '').replace(/\r\n/g, '\n');

  // If there are no subs, cleanly omit the default "Matchplay / Subs" block so there's no empty section
  if (subPlayers.length === 0) {
    text = text.replace(/\n{0,2}Matchplay \/ Subs:?\s*\n(?:\[Subs\]|\{Subs\})(?=\n|$)/i, '');
  }

  // Omit blank Location, Time, or Warmup label lines cleanly when empty in Matchplay templates
  if (isPractice && !cleanLocation) {
    text = text.replace(/(?:^|\n)[ \t]*Location:[ \t]*(?:\[Location\]|\{Location\})[ \t]*(?=\n|$)/gi, '');
  }
  if (!mpTimes.timeWindow) {
    text = text.replace(/(?:^|\n)[ \t]*Time:[ \t]*(?:\[Time\]|\{Time\})[ \t]*(?=\n|$)/gi, '');
  }
  if (!mpTimes.warmup) {
    text = text.replace(/(?:^|\n)[ \t]*Warmup:[ \t]*(?:\[Warmup\]|\{Warmup\})[ \t]*(?=\n|$)/gi, '');
  }

  // If no RSVP link is active, cleanly omit standalone link cue lines and adapt link-dependent phrasing
  if (!cleanRsvpUrl) {
    text = text
      .replace(
        /(?:^|\n{1,2})(?:(?:Tap\s+to\s+confirm(?:\s*\([^)\n]*\))?|(?:Quick\s+)?(?:Confirm|RSVP(?:\s+Link)?))\s*:?[ \t]*(?:\n[ \t]*)?)?(?:\[RSVP(?:\s+Link)?\]|\{RsvpLink\})[ \t]*(?=\n|$)/gi,
        ''
      )
      .replace(/[ \t]+using the link below\b/gi, '')
      .replace(/\bplease use the link below\b/gi, (match) =>
        match[0] === 'P' ? 'Please reply IN or OUT' : 'please reply IN or OUT'
      );
  }

  const sessionFallback = 'Club Matchplay';
  const opponentFallback = isPractice ? 'Practice Match Play' : 'Opponent';

  return text
    .replace(/\[Team\]|\{Team\}/g, team.name || 'My JTT Team')
    .replace(/\[Date\]|\{Date\}/g, m.date || 'TBD')
    .replace(/\[Session\]|\{Session\}/gi, m.opponent.trim() || sessionFallback)
    .replace(/\[Opponent\]|\{Opponent\}/g, m.opponent.trim() || opponentFallback)
    .replace(/\[Location\]|\{Location\}/g, cleanLocation || (isPractice ? '' : 'TBD'))
    .replace(/\[Home\/Away\]|\{HomeAway\}/g, m.homeAway || 'Home')
    .replace(/\[Check-In\]|\{CheckInTime\}/g, m.checkInTime || 'TBD')
    .replace(/\[Time\]|\{Time\}/gi, mpTimes.timeWindow)
    .replace(/\[Start\]|\{Start\}/gi, mpTimes.start)
    .replace(/\[End\]|\{End\}/gi, mpTimes.end)
    .replace(/\[Warmup\]|\{Warmup\}/gi, mpTimes.warmup)
    .replace(/\[Rounds\]|\{Rounds\}/gi, roundsSummary)
    .replace(/\[Schedule\]|\{Schedule\}/gi, scheduleSummary)
    .replace(/\[R1\]|\{R1\}/gi, mpTimes.r1)
    .replace(/\[R2\]|\{R2\}/gi, mpTimes.r2)
    .replace(/\[R3\]|\{R3\}/gi, mpTimes.r3)
    .replace(/\[Doubles\]|\{DoublesTime\}/g, m.doublesTime || 'TBD')
    .replace(/\[Singles\]|\{SinglesTime\}/g, m.singlesTime || 'TBD')
    .replace(/\{PendingList\}/g, pending)
    .replace(/\[Lineup\]|\{LineupBlock\}/g, formatTeamLineupBlock(team))
    .replace(/\[Subs\]|\{Subs\}/g, subs)
    .replace(/\[RSVP(?:\s+Link)?\]|\{RsvpLink\}/gi, cleanRsvpUrl)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

export const attachRsvpLinkToMessage = (message: string, tpl: string, rsvpUrl?: string): string => {
  const cleanUrl = (rsvpUrl || '').trim();
  if (!cleanUrl) return message;
  if (hasRsvpLinkTag(tpl) || message.includes(cleanUrl)) return message;
  return `${message}\n\nTap to confirm (no login):\n${cleanUrl}`;
};

export const buildCoachTextMessage = (team: Team): string => {
  const datePart = (team.matchInfo.date || '').trim() || 'Match Day';
  const header = isTeamInPracticeMode(team)
    ? `Practice Lineup for ${datePart}`
    : `JTT Lineup for ${datePart}`;
  const lineupBlock = formatTeamLineupBlock(team);
  return lineupBlock ? `${header}\n\n${lineupBlock}` : header;
};

export const buildMatchplayGuestInviteMessage = (team: Team, guestUrl: string): string => {
  const m = team.matchInfo;
  const sessionTitle = (m.opponent || '').trim() || 'Club Matchplay';
  const mpTimes = resolveMatchplayTemplateTimes(team);
  const cleanDate = (m.date || '').trim();
  const cleanLocation = (m.location || '').trim();
  const cleanUrl = (guestUrl || '').trim();

  const detailLines = [
    ...(cleanDate ? [`Date: ${cleanDate}`] : []),
    ...(mpTimes.timeWindow ? [`Time: ${mpTimes.timeWindow}`] : []),
    ...(mpTimes.warmup ? [`Warmup: ${mpTimes.warmup}`] : []),
    ...(cleanLocation ? [`Location: ${cleanLocation}`] : [])
  ];

  const blocks = [
    `Hi! We'd love to have your player join us for ${sessionTitle}:`,
    ...(detailLines.length > 0 ? [detailLines.join('\n')] : []),
    cleanUrl
      ? `Tap this link to add your player's name and parent phone to confirm they're IN (no login needed):\n${cleanUrl}`
      : `Reply with your player's full name to confirm they're IN.`
  ];

  return blocks.join('\n\n');
};
