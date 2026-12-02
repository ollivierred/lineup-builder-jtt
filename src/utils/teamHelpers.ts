import type { MatchHistoryEntry, Player, PlayerStats, SeasonRecord, Team } from '../types';
import { uid } from './storage';

export const getPlayerName = (team: Team, playerId: string): string => {
  if (!playerId) return '';
  return team.players.find((p) => p.id === playerId)?.name || '';
};

export const formatTimeInput = (raw: string): string => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';

  const match = trimmed.match(/^(\d{1,4})(?:[:.](\d{1,2}))?\s*(a|am|p|pm)?\.?$/i);
  if (!match) return trimmed;

  const first = match[1];
  const explicitMin = match[2];
  const rawMeridiem = match[3]?.toLowerCase() || '';

  let hours = 0;
  let minutes = 0;

  if (explicitMin !== undefined) {
    if (first.length > 2) return trimmed;
    hours = parseInt(first, 10);
    minutes = parseInt(explicitMin, 10);
  } else if (first.length <= 2) {
    hours = parseInt(first, 10);
    minutes = 0;
  } else if (first.length === 3) {
    hours = parseInt(first.slice(0, 1), 10);
    minutes = parseInt(first.slice(1), 10);
  } else {
    hours = parseInt(first.slice(0, 2), 10);
    minutes = parseInt(first.slice(2), 10);
  }

  if (Number.isNaN(hours) || Number.isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return trimmed;
  }

  let meridiem: 'AM' | 'PM';
  if (hours === 0) {
    hours = 12;
    meridiem = 'AM';
  } else if (hours >= 13) {
    if (rawMeridiem.startsWith('a')) return trimmed;
    hours -= 12;
    meridiem = 'PM';
  } else if (rawMeridiem) {
    meridiem = rawMeridiem.startsWith('a') ? 'AM' : 'PM';
  } else {
    meridiem = hours >= 7 && hours <= 11 ? 'AM' : 'PM';
  }

  const mm = String(minutes).padStart(2, '0');
  return `${hours}:${mm} ${meridiem}`;
};

export const getAvailabilityCounts = (team: Team) => {
  let inCount = 0;
  let pendingCount = 0;
  let outCount = 0;
  team.players.forEach((p) => {
    if (p.status === 'in') inCount++;
    else if (p.status === 'out') outCount++;
    else pendingCount++;
  });
  return { inCount, pendingCount, outCount };
};

export const computePlayerStats = (team: Team): Record<string, PlayerStats> => {
  const stats: Record<string, PlayerStats> = {};
  team.players.forEach((p) => {
    stats[p.id] = { totalPlayed: 0, singles: 0, doubles: 0, mixed: 0, timesOut: 0 };
  });
  team.history.forEach((match) => {
    const playedIds = new Set<string>();
    (match.entries || []).forEach((entry) => {
      if (!stats[entry.playerId]) return;
      playedIds.add(entry.playerId);
      stats[entry.playerId].totalPlayed++;
      if (entry.format === 'Singles') stats[entry.playerId].singles++;
      else if (entry.format === 'Mixed') stats[entry.playerId].mixed++;
      else stats[entry.playerId].doubles++;
    });
    team.players.forEach((p) => {
      if (!playedIds.has(p.id)) stats[p.id].timesOut++;
    });
  });
  return stats;
};

export const computeSeasonRecord = (team: Team): SeasonRecord => {
  let wins = 0;
  let losses = 0;
  let ties = 0;
  team.history.forEach((m) => {
    if (m.result === 'W') wins++;
    else if (m.result === 'L') losses++;
    else if (m.result === 'T') ties++;
  });
  return { wins, losses, ties, total: team.history.length };
};

export const computeScorecardTotals = (team: Team) => {
  let ourGames = 0;
  let oppGames = 0;
  let hasAnyScore = false;
  team.courts.forEach((c) => {
    const o = parseInt(c.ourScore, 10);
    const a = parseInt(c.oppScore, 10);
    if (!Number.isNaN(o)) {
      ourGames += o;
      hasAnyScore = true;
    }
    if (!Number.isNaN(a)) {
      oppGames += a;
      hasAnyScore = true;
    }
  });
  return { ourGames, oppGames, hasAnyScore };
};

export const getUnassignedAvailablePlayers = (team: Team): Player[] => {
  const assigned = new Set<string>();
  team.courts.forEach((c) =>
    c.slots.forEach((pid) => {
      if (pid) assigned.add(pid);
    })
  );
  return team.players.filter((p) => p.status === 'in' && !assigned.has(p.id));
};

export const buildMatchHistoryEntry = (team: Team): MatchHistoryEntry => {
  const entries: { playerId: string; format: string }[] = [];
  team.courts.forEach((c) => {
    c.slots.forEach((pid) => {
      if (pid) entries.push({ playerId: pid, format: c.type || 'Doubles' });
    });
  });
  const { ourGames, oppGames, hasAnyScore } = computeScorecardTotals(team);
  let result: '' | 'W' | 'L' | 'T' = '';
  if (hasAnyScore) {
    result = ourGames > oppGames ? 'W' : ourGames < oppGames ? 'L' : 'T';
  }
  return {
    id: uid('match'),
    date: team.matchInfo.date || 'Match Day',
    opponent: team.matchInfo.opponent || 'Opponent',
    homeAway: team.matchInfo.homeAway || 'Home',
    result,
    scoreSummary: hasAnyScore ? `${ourGames}-${oppGames}` : '',
    entries
  };
};

export const formatTeamLineupBlock = (team: Team): string => {
  const m = team.matchInfo;
  const formatWaveSection = (timeVal: string, waveTitle: string, courts: Team['courts']) => {
    if (courts.length === 0) return '';
    const timeStr = (timeVal || '').trim() || 'TBD';
    const allDoubles = courts.every((c) => c.type !== 'Singles');
    const allSingles = courts.every((c) => c.type === 'Singles');
    const headerLabel = allDoubles ? 'Doubles' : allSingles ? 'Singles' : waveTitle;
    const rows = courts
      .map((c, idx) => {
        const prefix = allDoubles || allSingles ? `#${idx + 1}` : c.label;
        return `• ${prefix}: ${c.slots.map((pid) => getPlayerName(team, pid) || 'Open').join(' / ')}`;
      })
      .join('\n');
    return `${timeStr} - ${headerLabel}:\n${rows}`;
  };
  return [
    formatWaveSection(m.doublesTime, '1st Hour', team.courts.filter((c) => c.timeSlot === '1st Hr')),
    formatWaveSection(m.singlesTime, '2nd Hour', team.courts.filter((c) => c.timeSlot === '2nd Hr'))
  ]
    .filter(Boolean)
    .join('\n\n');
};

export const applyTemplateTags = (tpl: string, team: Team): string => {
  const m = team.matchInfo;
  const pending = team.players.filter((p) => p.status === 'pending').map((p) => `• ${p.name}`).join('\n') || '• None';
  const subs = getUnassignedAvailablePlayers(team).map((p) => `• ${p.name}`).join('\n') || '• None';

  return String(tpl || '')
    .replace(/\[Team\]|\{Team\}/g, team.name || 'My JTT Team')
    .replace(/\[Date\]|\{Date\}/g, m.date || 'TBD')
    .replace(/\[Opponent\]|\{Opponent\}/g, m.opponent || 'Opponent')
    .replace(/\[Location\]|\{Location\}/g, m.location || 'TBD')
    .replace(/\[Home\/Away\]|\{HomeAway\}/g, m.homeAway || 'Home')
    .replace(/\[Check-In\]|\{CheckInTime\}/g, m.checkInTime || 'TBD')
    .replace(/\[Doubles\]|\{DoublesTime\}/g, m.doublesTime || 'TBD')
    .replace(/\[Singles\]|\{SinglesTime\}/g, m.singlesTime || 'TBD')
    .replace(/\{PendingList\}/g, pending)
    .replace(/\[Lineup\]|\{LineupBlock\}/g, formatTeamLineupBlock(team))
    .replace(/\[Subs\]|\{Subs\}/g, subs);
};

export const buildCoachTextMessage = (team: Team): string => {
  const m = team.matchInfo;
  return `${team.name} vs ${m.opponent || 'Opponent'} (${m.date || 'Match Day'})\n\n${formatTeamLineupBlock(team)}`;
};

export const formatPhoneInput = (raw: string): string => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  if (hasLeadingPlus && digits.length >= 7 && digits.length <= 15) {
    return `+${digits}`;
  }
  return trimmed.slice(0, 32);
};

export const sanitizeSmsNumber = (phone: string): string => {
  const trimmed = String(phone || '').trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 3) return '';
  return `${hasPlus ? '+' : ''}${digits}`.slice(0, 16);
};

export const buildPersonalizedCheckInMessage = (tpl: string, team: Team, playerName?: string): string => {
  const base = applyTemplateTags(tpl, team);
  const cleanName = String(playerName || '').trim();
  if (!cleanName) return base;
  const firstName = cleanName.split(/\s+/)[0] || cleanName;
  return base.replace(/\[<First Name\/>\]|\[First Name\]|\{FirstName\}/gi, firstName);
};

export const buildSmsHref = (phones: string[], body: string): string => {
  const seen = new Set<string>();
  const cleanPhones: string[] = [];
  phones.forEach((raw) => {
    const cleaned = sanitizeSmsNumber(raw);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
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
