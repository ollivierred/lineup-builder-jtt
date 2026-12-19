import { describe, expect, it } from 'bun:test';
import type { Court, MatchInfo, Player, Team } from '../src/types';
import {
  MAX_TEAM_COURTS,
  applyTemplateTags,
  attachRsvpLinkToMessage,
  buildArchivedSeason,
  buildAutoFilledCourts,
  buildClubPracticeSession,
  buildCoachTextMessage,
  buildConfiguredCourts,
  buildMatchHistoryEntry,
  buildPersonalizedCheckInMessage,
  buildSeasonWrapUpText,
  buildSuggestedPracticeSetup,
  computePlayerStats,
  computeScorecardTotals,
  computeSeasonRecord,
  findLoggedMatchForCurrentWeek,
  findRecentMatchLoggedByOtherCoach,
  formatLoggedAttribution,
  formatLoggedDateTime,
  formatPhoneInput,
  formatShortLoggedAge,
  formatSiblingNames,
  getAvailabilityCounts,
  getCourtSetupCounts,
  getDefaultSeasonLabel,
  getMergedArchivedSeasons,
  getTeamCoverageMetrics,
  groupArchivedSeasonsByLabel,
  groupPlayersByHousehold,
  isLoggedByOtherCoach,
  isRecentlyLoggedMatch,
  isTeamInOffseason,
  isTeamInPracticeMode,
  teamHasLoggableActivity,
  upsertPlayersIntoClubRoster
} from '../src/utils/teamHelpers';
import {
  DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE,
  DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE,
  DEFAULT_MATCHPLAY_PRESET,
  LEGACY_DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATES,
  LEGACY_DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATES
} from '../src/constants';
import { parsePreselectedPlayerIds, resolveMatchingPollPlayerIds } from '../src/components/ParentRsvpPage';
import { CLUB_PRACTICE_TEAM_ID, normalizeState } from '../src/utils/storage';
import { sanitizeStateForCloud } from '../src/utils/cloudSync';
import { computeWorkspaceMetaSignature } from '../src/utils/syncSignatures';
import {
  buildAppRootUrl,
  buildCoachInviteUrl,
  buildRsvpPollPlayers,
  buildRsvpUrl,
  computeRsvpPollMetaSignatureFromPoll,
  computeRsvpPollMetaSignatureFromTeam,
  computeRsvpPollPlayersSignature,
  extractCoachInviteIdFromUrl,
  generateRsvpPollToken,
  isValidRsvpPollToken,
  reconcileRsvpResponsesIntoTeam
} from '../src/utils/rsvpSync';
import { applyScheduledMatchToInfo, parseScheduleLines } from '../src/utils/scheduleHelpers';
import {
  PRACTICE_WARMUP_SUMMARY,
  assignSuggestedPracticePools,
  buildPracticePoolCourts,
  computePracticeScorecardStats,
  describePracticePoolPlan,
  formatPracticeMatchplayMessage,
  formatPracticeRoundStamp,
  formatPracticeScheduleLine,
  getPlayerPracticeGroups,
  getPracticePoolByes,
  getPracticeRoundTimes,
  isMatchplayLineupComplete,
  suggestPracticeGroupPlan
} from '../src/utils/practicePools';

const baseMatchInfo: MatchInfo = {
  date: '2026-06-14',
  opponent: 'Oakridge Tennis',
  location: 'Metro Park Courts',
  homeAway: 'Home',
  checkInTime: '3:45 PM',
  doublesTime: '4:00 PM',
  singlesTime: '5:00 PM',
  locked: false,
  lineupLocked: false
};

const makePlayer = (id: string, name: string, status: Player['status'] = 'in', gender = 'M'): Player => ({
  id,
  name,
  gender,
  status,
  available: status === 'in'
});

const makeDefaultCourts = (): Court[] => [
  { id: 'd1', type: 'Doubles', label: 'Doubles #1', timeSlot: '1st Hr', slots: ['', ''], oppNames: ['', ''], ourScore: '', oppScore: '', ourTb: '', oppTb: '', showTb: false },
  { id: 'd2', type: 'Doubles', label: 'Doubles #2', timeSlot: '1st Hr', slots: ['', ''], oppNames: ['', ''], ourScore: '', oppScore: '', ourTb: '', oppTb: '', showTb: false },
  { id: 's1', type: 'Singles', label: 'Singles #1', timeSlot: '2nd Hr', slots: [''], oppNames: [''], ourScore: '', oppScore: '', ourTb: '', oppTb: '', showTb: false },
  { id: 's2', type: 'Singles', label: 'Singles #2', timeSlot: '2nd Hr', slots: [''], oppNames: [''], ourScore: '', oppScore: '', ourTb: '', oppTb: '', showTb: false }
];

const makeTeam = (overrides: Partial<Team> = {}): Team => ({
  id: 'team-1',
  name: "14's - Baseline Club",
  matchInfo: baseMatchInfo,
  players: [
    makePlayer('p1', 'Jordan Ellis', 'in', 'M'),
    makePlayer('p2', 'Maya Chen', 'in', 'F'),
    makePlayer('p3', 'Owen Brooks', 'in', 'M'),
    makePlayer('p4', 'Harper Reid', 'in', 'F'),
    makePlayer('p5', 'Lucas Hayes', 'in', 'M'),
    makePlayer('p6', 'Clara Vance', 'in', 'F')
  ],
  courts: makeDefaultCourts(),
  history: [],
  deletedHistory: [],
  ...overrides
});

describe('teamHelpers', () => {
  it('schedules all 6 distinct available players with no same-wave double booking', () => {
    const team = makeTeam();
    const result = buildAutoFilledCourts(team);

    expect(result.filledSlots).toBe(6);
    expect(result.distinctPlayersScheduled).toBe(6);

    for (const wave of ['1st Hr', '2nd Hr'] as const) {
      const assigned = result.courts
        .filter((c) => c.timeSlot === wave)
        .flatMap((c) => c.slots)
        .filter(Boolean);
      expect(new Set(assigned).size).toBe(assigned.length);
    }
  });

  it('auto-splits stacked hours when only 3 players are checked IN', () => {
    const team = makeTeam({
      players: [
        makePlayer('p1', 'Jordan Ellis', 'in'),
        makePlayer('p2', 'Maya Chen', 'in'),
        makePlayer('p3', 'Owen Brooks', 'in')
      ]
    });

    const result = buildAutoFilledCourts(team);
    expect(result.autoSplitHours).toBe(true);
    expect(result.filledSlots).toBe(6);
    expect(result.distinctPlayersScheduled).toBe(3);

    const firstHr = result.courts.filter((c) => c.timeSlot === '1st Hr').flatMap((c) => c.slots);
    const secondHr = result.courts.filter((c) => c.timeSlot === '2nd Hr').flatMap((c) => c.slots);
    expect(new Set(firstHr).size).toBe(3);
    expect(new Set(secondHr).size).toBe(3);
  });

  it('prioritizes players with fewer prior matches when rotating subs', () => {
    const team = makeTeam({
      players: [
        makePlayer('p1', 'Heavy Player', 'in'),
        makePlayer('p2', 'Player Two', 'in'),
        makePlayer('p3', 'Player Three', 'in'),
        makePlayer('p4', 'Player Four', 'in'),
        makePlayer('p5', 'Player Five', 'in'),
        makePlayer('p6', 'Player Six', 'in'),
        makePlayer('p7', 'Fresh Player', 'in')
      ],
      history: [
        {
          id: 'm1',
          date: '2026-06-01',
          opponent: 'Lakeside',
          homeAway: 'Home',
          result: 'W',
          scoreSummary: '24-12',
          entries: [
            { playerId: 'p1', format: 'Doubles' },
            { playerId: 'p1', format: 'Singles' }
          ],
          availablePlayerIds: ['p1', 'p7']
        }
      ]
    });

    const stats = computePlayerStats(team);
    expect(stats.p1.totalPlayed).toBe(2);
    expect(stats.p7.totalPlayed).toBe(0);
    expect(stats.p7.timesOut).toBe(1);

    const result = buildAutoFilledCourts(team);
    const scheduledIds = new Set(result.courts.flatMap((c) => c.slots).filter(Boolean));
    expect(scheduledIds.has('p7')).toBe(true);
    expect(scheduledIds.has('p1')).toBe(false);
  });

  it('computes scorecard totals and season record accurately', () => {
    const courts = makeDefaultCourts();
    courts[0].ourScore = '6';
    courts[0].oppScore = '3';
    courts[1].ourScore = '4';
    courts[1].oppScore = '6';
    courts[2].ourScore = '6';
    courts[2].oppScore = '2';

    const team = makeTeam({
      courts,
      history: [
        { id: 'm1', date: '2026-05-01', opponent: 'A', homeAway: 'Home', result: 'W', scoreSummary: '20-10', entries: [] },
        { id: 'm2', date: '2026-05-08', opponent: 'B', homeAway: 'Away', result: 'L', scoreSummary: '10-20', entries: [] },
        { id: 'm3', date: '2026-05-15', opponent: 'C', homeAway: 'Home', result: 'T', scoreSummary: '15-15', entries: [] }
      ]
    });

    const totals = computeScorecardTotals(team);
    expect(totals).toEqual({ ourGames: 16, oppGames: 11, hasAnyScore: true });

    const record = computeSeasonRecord(team);
    expect(record).toEqual({ wins: 1, losses: 1, ties: 1, total: 3 });
  });

  it('counts availability statuses, formats phone numbers, and fills template tags', () => {
    const team = makeTeam({
      players: [
        makePlayer('p1', 'A', 'in'),
        makePlayer('p2', 'B', 'pending'),
        makePlayer('p3', 'C', 'out')
      ]
    });

    expect(getAvailabilityCounts(team)).toEqual({
      inCount: 1,
      pendingCount: 1,
      outCount: 1
    });

    expect(formatPhoneInput('15551234567')).toBe('(555) 123-4567');

    const rendered = applyTemplateTags('vs [Opponent] at [Location] ([Team])', team);
    expect(rendered).toBe("vs Oakridge Tennis at Metro Park Courts (14's - Baseline Club)");
  });

  it('formats Coaches lineup message for standard and 3-player Doubles/Singles split hours', () => {
    const courts = makeDefaultCourts();
    courts[0].slots = ['p1', 'p2'];
    courts[1].slots = ['p3', 'p4'];
    courts[2].slots = ['p5'];
    courts[3].slots = ['p6'];

    const standardMsg = buildCoachTextMessage(makeTeam({ courts }));
    expect(standardMsg).toBe(
      [
        'JTT Lineup for 2026-06-14',
        '',
        '4:00 PM - Doubles',
        '#1. Jordan Ellis / Maya Chen',
        '#2. Owen Brooks / Harper Reid',
        '',
        '5:00 PM - Singles',
        '#1. Lucas Hayes',
        '#2. Clara Vance'
      ].join('\n')
    );

    const threePlayerTeam = makeTeam({
      players: [
        makePlayer('p1', 'Jordan Ellis', 'in'),
        makePlayer('p2', 'Maya Chen', 'in'),
        makePlayer('p3', 'Owen Brooks', 'in')
      ]
    });
    const autoSplit = buildAutoFilledCourts(threePlayerTeam);
    const splitMsg = buildCoachTextMessage({ ...threePlayerTeam, courts: autoSplit.courts });
    expect(splitMsg).toContain('JTT Lineup for 2026-06-14');
    expect(splitMsg).toContain('4:00 PM - Doubles/Singles');
    expect(splitMsg).toContain('5:00 PM - Doubles/Singles');
    expect(splitMsg).toContain('#1D.');
    expect(splitMsg).toContain('#1S.');
    expect(splitMsg).toContain('#2D.');
    expect(splitMsg).toContain('#2S.');
  });

  it('handles defaulted courts in coverage metrics, auto-fill, and lineup messages', () => {
    const courts = makeDefaultCourts();
    courts[1] = { ...courts[1], isDefaulted: true, slots: ['', ''] };

    const twoPlayerTeam = makeTeam({
      players: [
        makePlayer('p1', 'Jordan Ellis', 'in'),
        makePlayer('p2', 'Maya Chen', 'in')
      ],
      courts
    });

    const metrics = getTeamCoverageMetrics(twoPlayerTeam);
    expect(metrics.defaultedMatches).toBe(1);
    expect(metrics.isShortPlayers).toBe(false);
    expect(metrics.isStandardCovered).toBe(true);
    expect(metrics.totalSlots).toBe(4);

    const auto = buildAutoFilledCourts(twoPlayerTeam);
    expect(auto.courts[1].isDefaulted).toBe(true);
    expect(auto.courts[1].slots).toEqual(['', '']);
    expect(auto.filledSlots).toBe(4);

    const msg = buildCoachTextMessage({ ...twoPlayerTeam, courts: auto.courts });
    expect(msg).toContain('#2. Default');

    const rawState = {
      teams: [{ ...twoPlayerTeam, courts: auto.courts }],
      activeTeamId: twoPlayerTeam.id,
      syncCode: 'TEST',
      templates: { availability: '', followup: '', lineup: '' },
      coachContacts: []
    };
    const normalized = normalizeState(rawState);
    expect(normalized.teams[0].courts[1].isDefaulted).toBe(true);
    expect(normalized.teams[0].courts[0].isDefaulted).toBeUndefined();

    const cloudSanitized = sanitizeStateForCloud(normalized);
    expect(cloudSanitized.teams[0].courts[1].isDefaulted).toBe(true);
    expect(cloudSanitized.teams[0].courts[0].isDefaulted).toBeUndefined();
  });

  it('respects player availabilityWindow in auto-fill so 1st/2nd hour restrictions are never violated', () => {
    const team = makeTeam({
      players: [
        { ...makePlayer('p1', 'First Hour Only', 'in', 'M'), availabilityWindow: '1st Hr' },
        { ...makePlayer('p2', 'Second Hour Only', 'in', 'F'), availabilityWindow: '2nd Hr' },
        makePlayer('p3', 'Full Player A', 'in', 'M'),
        makePlayer('p4', 'Full Player B', 'in', 'F'),
        makePlayer('p5', 'Full Player C', 'in', 'M'),
        makePlayer('p6', 'Full Player D', 'in', 'F')
      ]
    });

    const result = buildAutoFilledCourts(team);
    const firstHrSlots = result.courts
      .filter((c) => c.timeSlot === '1st Hr')
      .flatMap((c) => c.slots)
      .filter(Boolean);
    const secondHrSlots = result.courts
      .filter((c) => c.timeSlot === '2nd Hr')
      .flatMap((c) => c.slots)
      .filter(Boolean);

    expect(firstHrSlots).not.toContain('p2');
    expect(secondHrSlots).not.toContain('p1');
    expect(result.filledSlots).toBe(6);
  });

  it('injects or appends Parent RSVP links cleanly in team and personalized Check-In messages', () => {
    const team = makeTeam();
    const url = 'https://clubhouse.example/?rsvp=rsvp_abcdef123456789012345678';
    const personalUrl = `${url}&p=p1`;

    const tagged = applyTemplateTags('Hi! RSVP for [Opponent] here: [RSVP Link]', team, url);
    expect(tagged).toBe(`Hi! RSVP for Oakridge Tennis here: ${url}`);

    const appended = attachRsvpLinkToMessage(
      'Hi! Can your player make Sunday?',
      'Hi! Can your player make Sunday?',
      url
    );
    expect(appended).toBe(`Hi! Can your player make Sunday?\n\nTap to confirm (no login):\n${url}`);

    const omittedWhenNoLink = applyTemplateTags(
      'Is [<First Name/>] available? Please confirm using the link below by Thursday.\n\nTap to confirm (no login):\n[RSVP Link]',
      team,
      ''
    );
    expect(omittedWhenNoLink).toBe('Is [<First Name/>] available? Please confirm by Thursday.');

    const followUpWhenNoLink = applyTemplateTags(
      'Still need to confirm—please use the link below as soon as you can.\n\nTap to confirm (no login):\n[RSVP Link]',
      team,
      ''
    );
    expect(followUpWhenNoLink).toBe('Still need to confirm—please reply IN or OUT as soon as you can.');

    const personalized = buildPersonalizedCheckInMessage(
      'Hi [First Name]! Checking availability vs [Opponent]',
      team,
      'Jordan Ellis',
      personalUrl
    );
    expect(personalized).toContain('Hi Jordan!');
    expect(personalized).toContain(`Tap to confirm (no login):\n${personalUrl}`);
  });

  it('preserves rsvpPollId and player RSVP metadata across normalization and cloud sanitization, and builds zero-PII poll rosters', () => {
    const token = generateRsvpPollToken();
    expect(token.length).toBe(16);
    expect(token.startsWith('rsvp_')).toBe(false);
    expect(isValidRsvpPollToken(token)).toBe(true);
    expect(isValidRsvpPollToken('rsvp_RirPuLAdDVZLohbBkQwoysKN')).toBe(true);
    expect(isValidRsvpPollToken('short')).toBe(false);
    expect(isValidRsvpPollToken('bad token with spaces!!')).toBe(false);
    expect(buildAppRootUrl('https://ollivierred.github.io/jtt-lineup/')).toBe(
      'https://ollivierred.github.io/jtt-lineup/'
    );
    expect(buildAppRootUrl('https://ollivierred.github.io/jtt-lineup')).toBe(
      'https://ollivierred.github.io/jtt-lineup/'
    );
    expect(buildAppRootUrl('https://ollivierred.github.io/jtt-lineup/index.html?x=1')).toBe(
      'https://ollivierred.github.io/jtt-lineup/'
    );
    expect(buildAppRootUrl('https://ollivierred.github.io/jtt-lineup/rsvp/?r=abc')).toBe(
      'https://ollivierred.github.io/jtt-lineup/'
    );
    expect(buildRsvpUrl(token)).toBe(`rsvp/?r=${token}`);
    expect(buildRsvpUrl(token, 'p1')).toBe(`rsvp/?r=${token}&p=p1`);
    expect(buildRsvpUrl(token, undefined, 'https://ollivierred.github.io/jtt-lineup/')).toBe(
      `https://ollivierred.github.io/jtt-lineup/rsvp/?r=${token}`
    );
    expect(buildRsvpUrl(token, 'p1', 'https://ollivierred.github.io/jtt-lineup')).toBe(
      `https://ollivierred.github.io/jtt-lineup/rsvp/?r=${token}&p=p1`
    );
    expect(buildRsvpUrl(token, undefined, 'https://clubhouse.example/')).toBe(
      `https://clubhouse.example/rsvp/?r=${token}`
    );
    const coachInviteLink = buildCoachInviteUrl(
      'inv_owner1_abc123',
      'https://ollivierred.github.io/jtt-lineup/index.html'
    );
    expect(coachInviteLink).toBe(
      'https://ollivierred.github.io/jtt-lineup/?coachInvite=inv_owner1_abc123'
    );
    expect(extractCoachInviteIdFromUrl(coachInviteLink)).toBe('inv_owner1_abc123');
    expect(extractCoachInviteIdFromUrl('https://clubhouse.example/?coachInvite=bad%20id!')).toBeNull();
    expect(extractCoachInviteIdFromUrl('https://clubhouse.example/')).toBeNull();

    const team = makeTeam({
      rsvpPollId: token,
      players: [
        {
          ...makePlayer('p1', 'Jordan Ellis', 'in', 'M'),
          phone: '(555) 111-2222',
          parent1Name: 'Sam Ellis',
          parent1Phone: '(555) 333-4444',
          availabilityWindow: '1st Hr',
          rsvpNote: 'Leaving right at 5:00 PM',
          rsvpUpdatedAtMs: 1700000000000
        }
      ]
    });

    const pollRoster = buildRsvpPollPlayers(team);
    expect(pollRoster.playerIds).toEqual(['p1']);
    expect(pollRoster.players).toEqual([{ id: 'p1', name: 'Jordan Ellis' }]);
    expect('phone' in pollRoster.players[0]).toBe(false);
    expect('parent1Phone' in pollRoster.players[0]).toBe(false);

    const rawState = {
      teams: [team],
      activeTeamId: team.id,
      syncCode: 'TEST',
      templates: { availability: '', followup: '', lineup: '' },
      coachContacts: []
    };
    const normalized = normalizeState(rawState);
    expect(normalized.teams[0].rsvpPollId).toBe(token);
    expect(normalized.teams[0].players[0].availabilityWindow).toBe('1st Hr');
    expect(normalized.teams[0].players[0].rsvpNote).toBe('Leaving right at 5:00 PM');
    expect(normalized.teams[0].players[0].rsvpUpdatedAtMs).toBe(1700000000000);

    const sanitized = sanitizeStateForCloud(normalized);
    expect(sanitized.teams[0].rsvpPollId).toBe(token);
    expect(sanitized.teams[0].players[0].availabilityWindow).toBe('1st Hr');
    expect(sanitized.teams[0].players[0].rsvpNote).toBe('Leaving right at 5:00 PM');
    expect(sanitized.teams[0].players[0].rsvpUpdatedAtMs).toBe(1700000000000);
  });

  it('parses bulk season schedules, applies scheduled matches, and preserves schedule across normalization and cloud sanitization', () => {
    const raw = [
      'Date, Opponent, Location, Home/Away',
      'Sun, Dec 20, @ Oakridge, Metro Park',
      'Dec 27 | vs Blue Valley | KCRC | Home',
      'Jan 3\tSummit South\tWestside Courts\tAway'
    ].join('\n');

    const parsed = parseScheduleLines(raw, {
      checkInTime: '3:45 PM',
      doublesTime: '4:00 PM',
      singlesTime: '5:00 PM'
    });

    expect(parsed.length).toBe(3);
    expect(parsed[0]).toMatchObject({
      date: 'Sun, Dec 20',
      opponent: 'Oakridge',
      location: 'Metro Park',
      homeAway: 'Away',
      checkInTime: '3:45 PM',
      doublesTime: '4:00 PM',
      singlesTime: '5:00 PM'
    });
    expect(parsed[1]).toMatchObject({
      date: 'Dec 27',
      opponent: 'Blue Valley',
      location: 'KCRC',
      homeAway: 'Home'
    });
    expect(parsed[2]).toMatchObject({
      date: 'Jan 3',
      opponent: 'Summit South',
      location: 'Westside Courts',
      homeAway: 'Away'
    });

    const lockedCurrent: MatchInfo = {
      ...baseMatchInfo,
      locked: true,
      lineupLocked: true
    };
    const nextWithoutTimes = {
      id: 'sched_1',
      date: 'Jan 10',
      opponent: 'Lakeside Club',
      location: 'North Courts',
      homeAway: 'Away' as const
    };
    const applied = applyScheduledMatchToInfo(lockedCurrent, nextWithoutTimes);
    expect(applied).toEqual({
      date: 'Jan 10',
      opponent: 'Lakeside Club',
      location: 'North Courts',
      homeAway: 'Away',
      checkInTime: '3:45 PM',
      doublesTime: '4:00 PM',
      singlesTime: '5:00 PM',
      locked: false,
      lineupLocked: false
    });

    const teamWithSchedule = makeTeam({ schedule: parsed });
    const normalized = normalizeState({
      teams: [teamWithSchedule],
      activeTeamId: teamWithSchedule.id,
      syncCode: 'TEST',
      templates: { availability: '', followup: '', lineup: '' },
      coachContacts: []
    });
    expect(normalized.teams[0].schedule?.length).toBe(3);
    expect(normalized.teams[0].schedule?.[0].opponent).toBe('Oakridge');

    const sanitized = sanitizeStateForCloud(normalized);
    expect(sanitized.teams[0].schedule?.length).toBe(3);
    expect(sanitized.teams[0].schedule?.[1].opponent).toBe('Blue Valley');
  });

  it('groups siblings sharing a parent phone into one household with multi-player RSVP links and natural names', () => {
    const p1: Player = {
      ...makePlayer('p1', 'Alex Rivera', 'pending'),
      parentPhones: ['(555) 123-4567', '(555) 987-6543']
    };
    const p2: Player = {
      ...makePlayer('p2', 'Jordan Lee', 'pending'),
      parentPhones: ['(555) 222-3333']
    };
    const p3: Player = {
      ...makePlayer('p3', 'Sam Rivera', 'pending'),
      parentPhones: ['5551234567']
    };
    const p4: Player = {
      ...makePlayer('p4', 'No Phone Player', 'pending'),
      parentPhones: []
    };

    const households = groupPlayersByHousehold([p1, p2, p3, p4]);
    expect(households).toHaveLength(2);
    expect(households[0].id).toBe('p1,p3');
    expect(households[0].players.map((p) => p.id)).toEqual(['p1', 'p3']);
    expect(households[0].displayName).toBe('Alex & Sam Rivera');
    expect(households[0].firstNamesText).toBe('Alex & Sam');
    expect(households[0].phones).toEqual(['(555) 123-4567', '(555) 987-6543']);

    expect(households[1].id).toBe('p2');
    expect(households[1].displayName).toBe('Jordan Lee');

    expect(formatSiblingNames(['Alex Rivera', 'Sam Rivera', 'Mia Rivera'])).toEqual({
      displayName: 'Alex, Sam & Mia Rivera',
      firstNamesText: 'Alex, Sam & Mia',
      lastNameText: 'Rivera'
    });
    expect(formatSiblingNames(['Alex Rivera', 'Sam Chen'])).toEqual({
      displayName: 'Alex Rivera & Sam Chen',
      firstNamesText: 'Alex & Sam',
      lastNameText: 'Rivera & Chen'
    });

    const token = generateRsvpPollToken();
    const familyUrl = buildRsvpUrl(token, ['p1', 'p3'], 'https://clubhouse.example/');
    expect(familyUrl).toBe(`https://clubhouse.example/rsvp/?r=${token}&p=p1,p3`);
    expect(parsePreselectedPlayerIds('p1,p3')).toEqual(['p1', 'p3']);
    expect(parsePreselectedPlayerIds('p1, p3, p1')).toEqual(['p1', 'p3']);

    const team = makeTeam({ players: [p1, p2, p3] });
    const msg = buildPersonalizedCheckInMessage(
      'Is [<First Name/>] available vs [Opponent]?\n\nTap to confirm (no login):\n[RSVP Link]',
      team,
      ['Alex Rivera', 'Sam Rivera'],
      familyUrl
    );
    expect(msg).toContain('Are Alex & Sam available vs Oakridge Tennis?');
    expect(msg).toContain(`Tap to confirm (no login):\n${familyUrl}`);

    const singleMsg = buildPersonalizedCheckInMessage(
      'Is [<First Name/>] available vs [Opponent]?',
      team,
      'Alex Rivera',
      familyUrl
    );
    expect(singleMsg).toContain('Is Alex available vs Oakridge Tennis?');
  });

  it('stamps, preserves, and detects recently logged weekly matches and co-coach attribution', () => {
    const nowMs = 1_750_000_000_000;
    const tenMinAgo = nowMs - 10 * 60_000;
    const nineDaysAgo = nowMs - 9 * 24 * 60 * 60 * 1000;

    const courts = makeDefaultCourts();
    courts[0].slots = ['p1', 'p2'];
    courts[0].ourScore = '6';
    courts[0].oppScore = '3';

    const team = makeTeam({ courts });
    const entry = buildMatchHistoryEntry(
      team,
      { uid: 'coach-2', name: 'Alex Morgan' },
      tenMinAgo
    );

    expect(entry.loggedByUid).toBe('coach-2');
    expect(entry.loggedByName).toBe('Alex Morgan');
    expect(entry.loggedAtMs).toBe(tenMinAgo);

    const teamWithHistory = makeTeam({
      courts,
      history: [entry]
    });

    // Preserved across storage normalization and cloud sanitization
    const normalized = normalizeState({
      teams: [teamWithHistory],
      activeTeamId: teamWithHistory.id,
      syncCode: 'TEST',
      templates: { availability: '', followup: '', lineup: '' },
      coachContacts: []
    });
    expect(normalized.teams[0].history[0].loggedByUid).toBe('coach-2');
    expect(normalized.teams[0].history[0].loggedByName).toBe('Alex Morgan');
    expect(normalized.teams[0].history[0].loggedAtMs).toBe(tenMinAgo);

    const sanitized = sanitizeStateForCloud(normalized);
    expect(sanitized.teams[0].history[0].loggedByUid).toBe('coach-2');
    expect(sanitized.teams[0].history[0].loggedByName).toBe('Alex Morgan');
    expect(sanitized.teams[0].history[0].loggedAtMs).toBe(tenMinAgo);

    // Current-week detection matches normalized date + opponent
    const caseVariantTeam = makeTeam({
      matchInfo: { ...baseMatchInfo, date: '  2026-06-14 ', opponent: 'oakridge   tennis' },
      history: [entry]
    });
    expect(findLoggedMatchForCurrentWeek(caseVariantTeam, nowMs)?.id).toBe(entry.id);

    // Different week does not match
    const nextWeekTeam = makeTeam({
      matchInfo: { ...baseMatchInfo, date: '2026-06-21', opponent: 'Lakeside Club' },
      history: [entry]
    });
    expect(findLoggedMatchForCurrentWeek(nextWeekTeam, nowMs)).toBeNull();

    // Recency, other-coach checks, and formatted attribution
    expect(isRecentlyLoggedMatch(entry, nowMs)).toBe(true);
    expect(isRecentlyLoggedMatch({ ...entry, loggedAtMs: nineDaysAgo }, nowMs)).toBe(false);
    expect(isLoggedByOtherCoach(entry, 'coach-1')).toBe(true);
    expect(isLoggedByOtherCoach(entry, 'coach-2')).toBe(false);
    expect(formatShortLoggedAge(tenMinAgo, nowMs)).toBe('10m ago');
    const expectedLoggedWhen = formatLoggedDateTime(tenMinAgo, nowMs);
    expect(expectedLoggedWhen.length).toBeGreaterThan(0);
    expect(formatLoggedAttribution(entry, 'coach-1', nowMs)).toBe(
      `Logged by Alex · ${expectedLoggedWhen}`
    );
    expect(formatLoggedAttribution(entry, 'coach-2', nowMs)).toBe(
      `Logged by you · ${expectedLoggedWhen}`
    );
    expect(
      formatLoggedAttribution({ ...entry, loggedByName: undefined }, 'coach-1', nowMs)
    ).toBe(`Logged by another coach · ${expectedLoggedWhen}`);
    expect(
      formatLoggedAttribution(
        { ...entry, loggedByUid: undefined, loggedByName: undefined },
        'coach-1',
        nowMs
      )
    ).toBe(`Logged ${expectedLoggedWhen}`);

    // Explicit local date/time formatting checks (same year, prior year, midnight/noon, invalid)
    const sameYearRef = new Date(2026, 11, 20, 12, 0).getTime();
    expect(formatLoggedDateTime(new Date(2026, 11, 14, 18, 15).getTime(), sameYearRef)).toBe(
      'Dec 14, 6:15 PM'
    );
    expect(formatLoggedDateTime(new Date(2026, 0, 5, 0, 5).getTime(), sameYearRef)).toBe(
      'Jan 5, 12:05 AM'
    );
    expect(formatLoggedDateTime(new Date(2026, 5, 1, 12, 0).getTime(), sameYearRef)).toBe(
      'Jun 1, 12:00 PM'
    );
    expect(formatLoggedDateTime(new Date(2025, 10, 8, 9, 30).getTime(), sameYearRef)).toBe(
      'Nov 8, 2025, 9:30 AM'
    );
    expect(formatLoggedDateTime(undefined, sameYearRef)).toBe('');

    // Recent co-coach log lookup respects viewer uid and 7-day window
    expect(findRecentMatchLoggedByOtherCoach(teamWithHistory, 'coach-1', nowMs)?.id).toBe(entry.id);
    expect(findRecentMatchLoggedByOtherCoach(teamWithHistory, 'coach-2', nowMs)).toBeNull();
    const staleOtherCoachTeam = makeTeam({
      history: [{ ...entry, loggedAtMs: nineDaysAgo }]
    });
    expect(findRecentMatchLoggedByOtherCoach(staleOtherCoachTeam, 'coach-1', nowMs)).toBeNull();
  });

  it('archives completed seasons with snapshotted player stats, formats wrap-up recaps, and preserves off-season data across storage and cloud sync', () => {
    expect(getDefaultSeasonLabel(new Date(2026, 2, 15))).toBe('Spring 2026');
    expect(getDefaultSeasonLabel(new Date(2026, 6, 4))).toBe('Summer 2026');
    expect(getDefaultSeasonLabel(new Date(2026, 9, 10))).toBe('Fall 2026');
    expect(getDefaultSeasonLabel(new Date(2026, 11, 13))).toBe('Winter 2026');

    const pastMatch = {
      id: 'm1',
      date: 'Sun, Nov 1',
      opponent: 'Valley Aces',
      homeAway: 'Home' as const,
      result: 'W' as const,
      scoreSummary: '20-12',
      entries: [
        { playerId: 'p1', format: 'Doubles' as const, ourScore: '6', oppScore: '2' },
        { playerId: 'p2', format: 'Doubles' as const, ourScore: '6', oppScore: '2' },
        { playerId: 'p-former', format: 'Singles' as const, ourScore: '6', oppScore: '4' }
      ]
    };

    const courts = makeDefaultCourts();
    courts[0].slots = ['p1', 'p3'];
    courts[0].ourScore = '4';
    courts[0].oppScore = '6';

    const team = makeTeam({
      courts,
      history: [pastMatch]
    });

    const finalMatch = buildMatchHistoryEntry(team, { uid: 'coach-1', name: 'Head Coach' }, 1_750_000_000_000);
    const archived = buildArchivedSeason(team, 'Fall 2026', finalMatch, '2026-12-13T18:00:00.000Z');

    expect(archived.label).toBe('Fall 2026');
    expect(archived.record).toEqual({ wins: 1, losses: 1, ties: 0, total: 2 });
    expect(archived.matches).toHaveLength(2);

    const p1Summary = archived.playerSummaries.find((s) => s.playerId === 'p1');
    expect(p1Summary).toMatchObject({
      name: 'Jordan Ellis',
      totalPlayed: 2,
      doubles: 2,
      singles: 0,
      timesOut: 0,
      gamesWon: 10
    });

    const p4Summary = archived.playerSummaries.find((s) => s.playerId === 'p4');
    expect(p4Summary).toMatchObject({
      name: 'Harper Reid',
      totalPlayed: 0,
      timesOut: 2
    });

    const formerSummary = archived.playerSummaries.find((s) => s.playerId === 'p-former');
    expect(formerSummary).toMatchObject({
      name: 'Former Player',
      totalPlayed: 1,
      singles: 1,
      gamesWon: 6
    });

    const recap = buildSeasonWrapUpText(team.name, archived);
    expect(recap).toContain("14's - Baseline Club — Fall 2026 Season Wrap-Up");
    expect(recap).toContain('Final Record: 1-1 (2 matches)');
    expect(recap).toContain('Jordan Ellis: 2 played (2D / 0S) · 10 games won');

    const offseasonTeam = makeTeam({
      seasonStatus: 'offseason',
      archivedSeasons: [archived],
      history: []
    });
    expect(isTeamInOffseason(offseasonTeam)).toBe(true);
    expect(isTeamInOffseason(team)).toBe(false);

    const normalized = normalizeState({
      teams: [offseasonTeam],
      activeTeamId: offseasonTeam.id,
      syncCode: 'TEST',
      templates: { availability: '', followup: '', lineup: '' },
      coachContacts: []
    });
    expect(normalized.teams[0].seasonStatus).toBe('offseason');
    expect(normalized.teams[0].archivedSeasons).toHaveLength(1);
    expect(normalized.teams[0].archivedSeasons?.[0].label).toBe('Fall 2026');
    expect(normalized.teams[0].archivedSeasons?.[0].record.wins).toBe(1);

    const sanitized = sanitizeStateForCloud(normalized);
    expect(sanitized.teams[0].seasonStatus).toBe('offseason');
    expect(sanitized.teams[0].archivedSeasons).toHaveLength(1);
    expect(sanitized.teams[0].archivedSeasons?.[0].playerSummaries[0].name).toBe('Jordan Ellis');
  });

  it('preserves workspace archivedSeasons and zero active teams after all teams are archived and removed', () => {
    const teamA = makeTeam({
      id: 'team_spring_14s',
      name: "14's - Baseline Club",
      history: [
        {
          id: 'm_1',
          date: 'Sat, Apr 4',
          opponent: 'Oakridge',
          homeAway: 'Home',
          result: 'W',
          scoreSummary: '28-14',
          entries: [{ playerId: 'p1', format: 'Doubles', ourScore: '6', oppScore: '2' }]
        }
      ]
    });

    const archived = buildArchivedSeason(teamA, 'Spring 2026', null, '2026-05-15T18:00:00.000Z');
    expect(archived.teamId).toBe('team_spring_14s');
    expect(archived.teamName).toBe("14's - Baseline Club");
    expect(buildSeasonWrapUpText('Fallback Name', archived)).toContain(
      "14's - Baseline Club — Spring 2026 Season Wrap-Up"
    );

    const normalizedEmpty = normalizeState({
      teams: [],
      activeTeamId: '',
      syncCode: 'CLUB',
      templates: { availability: '', followup: '', lineup: '' },
      coachContacts: [],
      archivedSeasons: [archived]
    });
    expect(normalizedEmpty.teams).toHaveLength(0);
    expect(normalizedEmpty.activeTeamId).toBe('');
    expect(normalizedEmpty.archivedSeasons).toHaveLength(1);
    expect(normalizedEmpty.archivedSeasons?.[0].teamName).toBe("14's - Baseline Club");

    const sanitizedEmpty = sanitizeStateForCloud(normalizedEmpty);
    expect(sanitizedEmpty.teams).toHaveLength(0);
    expect(sanitizedEmpty.activeTeamId).toBe('');
    expect(sanitizedEmpty.archivedSeasons).toHaveLength(1);
    expect(sanitizedEmpty.archivedSeasons?.[0].teamId).toBe('team_spring_14s');

    const sigBefore = computeWorkspaceMetaSignature(
      { ...sanitizedEmpty, archivedSeasons: [] },
      true
    );
    const sigAfter = computeWorkspaceMetaSignature(sanitizedEmpty, true);
    expect(sigAfter).not.toBe(sigBefore);

    const legacyArchive = {
      ...archived,
      id: 'season_legacy_1',
      teamName: undefined,
      archivedAt: '2025-11-10T18:00:00.000Z'
    };
    const merged = getMergedArchivedSeasons([archived], [
      makeTeam({
        id: 'team_legacy',
        name: "12's - Legacy Squad",
        archivedSeasons: [legacyArchive, archived]
      })
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0].id).toBe(archived.id);
    expect(merged[1].id).toBe('season_legacy_1');

    // Grouping 3 teams archived under the same season produces 1 past season containing 3 teams
    const teamB = makeTeam({ id: 'team_b', name: "18's - Strikers" });
    const teamC = makeTeam({ id: 'team_c', name: "12's - Challengers" });
    const grouped = groupArchivedSeasonsByLabel([
      archived,
      buildArchivedSeason(teamB, 'Spring 2026', null, '2026-05-15T18:01:00.000Z'),
      buildArchivedSeason(teamC, 'spring 2026', null, '2026-05-15T18:02:00.000Z')
    ]);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].label).toBe('Spring 2026');
    expect(grouped[0].teams).toHaveLength(3);
    expect(grouped[0].totalMatches).toBe(1);
    expect(grouped[0].teams.map((t) => t.teamName)).toEqual([
      "12's - Challengers",
      "14's - Baseline Club",
      "18's - Strikers"
    ]);
    expect(merged[1].teamName).toBe("12's - Legacy Squad");

    // normalizeState auto-lifts legacy team-level archives from ALL teams into workspace archivedSeasons
    const legacyArchive2 = {
      ...archived,
      id: 'season_legacy_2',
      teamName: undefined,
      archivedAt: '2025-11-12T18:00:00.000Z'
    };
    const liftedState = normalizeState({
      teams: [
        makeTeam({ id: 't_one', name: "12's - Blue", archivedSeasons: [legacyArchive] }),
        makeTeam({ id: 't_two', name: "14's - Gold", archivedSeasons: [legacyArchive2] })
      ],
      activeTeamId: 't_one',
      syncCode: 'CLUB',
      templates: { availability: '', followup: '', lineup: '' },
      coachContacts: []
    });
    expect(liftedState.archivedSeasons).toHaveLength(2);
    expect(liftedState.archivedSeasons?.[0].teamName).toBe("14's - Gold");
    expect(liftedState.archivedSeasons?.[1].teamName).toBe("12's - Blue");
  });

  it('combines all JTT teams into a unified club practice pool with subtle squad tags, protects JTT history logging, rotates pairings, and syncs cleanly', () => {
    const teamA = makeTeam({
      id: 'team-a',
      name: "14's - Baseline Club",
      players: [
        { id: 'p1', name: 'Alex Morgan', gender: 'M', status: 'in', available: true, parentPhones: ['(555) 111-1111'] },
        { id: 'p2', name: 'Blake Chen', gender: 'M', status: 'out', available: false },
        { id: 'p3', name: 'Casey Kim', gender: 'F', status: 'in', available: true, availabilityWindow: '1st Hr' }
      ]
    });
    const teamB = makeTeam({
      id: 'team-b',
      name: "14's - Green Aces",
      players: [
        // Shared player across both squads (different phone + different casing)
        { id: 'p1b', name: 'alex   morgan', gender: 'M', status: 'pending', available: false, parentPhones: ['(555) 222-2222'] },
        { id: 'p4', name: 'Devon Patel', gender: 'F', status: 'in', available: true },
        { id: 'p5', name: 'Ellis Brooks', gender: 'M', status: 'in', available: true, availabilityWindow: '2nd Hr' },
        { id: 'p6', name: 'Finley Hayes', gender: 'F', status: 'in', available: true }
      ]
    });

    const initialPool = buildClubPracticeSession([teamA, teamB]);
    expect(initialPool.id).toBe(CLUB_PRACTICE_TEAM_ID);
    expect(initialPool.name).toBe('Club Practice');
    expect(isTeamInPracticeMode(initialPool)).toBe(true);
    expect(isTeamInOffseason(initialPool)).toBe(false);
    expect(initialPool.players).toHaveLength(6);

    const alex = initialPool.players.find((p) => p.name === 'Alex Morgan');
    expect(alex?.squadTag).toBe("14's - Baseline Club · 14's - Green Aces");
    expect(alex?.parentPhones).toEqual(['(555) 111-1111', '(555) 222-2222']);
    expect(initialPool.players.find((p) => p.name === 'Devon Patel')?.squadTag).toBe("14's - Green Aces");
    // Fresh practice pool starts everyone Pending so coaches run a fresh practice roll call
    expect(initialPool.players.every((p) => p.status === 'pending')).toBe(true);

    // Re-syncing preserves existing practice statuses, courts, and guest players added only to practice
    const withExistingProgress: Team = {
      ...initialPool,
      matchInfo: { ...baseMatchInfo, opponent: '' },
      players: [
        ...initialPool.players.map((p) => ({
          ...p,
          status: 'in' as const,
          available: true,
          ...(p.name === 'Casey Kim' ? { availabilityWindow: '1st Hr' as const } : {}),
          ...(p.name === 'Ellis Brooks' ? { availabilityWindow: '2nd Hr' as const } : {})
        })),
        { id: 'guest-1', name: 'Guest Junior', gender: 'F', status: 'in', available: true }
      ],
      courts: [
        { id: 'c1', type: 'Doubles', label: 'Doubles 1', timeSlot: '1st Hr', slots: [initialPool.players[0].id, initialPool.players[1].id], oppNames: ['', ''], ourScore: '6', oppScore: '4', ourTb: '', oppTb: '', showTb: false },
        { id: 'c2', type: 'Doubles', label: 'Doubles 2', timeSlot: '1st Hr', slots: [initialPool.players[2].id, initialPool.players[3].id], oppNames: ['', ''], ourScore: '', oppScore: '', ourTb: '', oppTb: '', showTb: false },
        { id: 'c3', type: 'Singles', label: 'Singles 1', timeSlot: '2nd Hr', slots: [initialPool.players[4].id], oppNames: [''], ourScore: '', oppScore: '', ourTb: '', oppTb: '', showTb: false },
        { id: 'c4', type: 'Singles', label: 'Singles 2', timeSlot: '2nd Hr', slots: [initialPool.players[5].id], oppNames: [''], ourScore: '', oppScore: '', ourTb: '', oppTb: '', showTb: false }
      ]
    };

    const resynced = buildClubPracticeSession([teamA, teamB], withExistingProgress);
    expect(resynced.players).toHaveLength(7);
    expect(resynced.players.find((p) => p.id === 'guest-1')?.name).toBe('Guest Junior');
    expect(resynced.players.find((p) => p.name === 'Alex Morgan')?.status).toBe('in');
    expect(resynced.courts[0].ourScore).toBe('6');
    // Head-to-head practice courts automatically upgrade legacy 2-slot Doubles / 1-slot Singles to 4 / 2
    expect(resynced.courts[0].slots).toHaveLength(4);
    expect(resynced.courts[0].slots.slice(0, 2)).toEqual([
      initialPool.players[0].id,
      initialPool.players[1].id
    ]);
    expect(resynced.courts[2].slots).toHaveLength(2);

    // Practice scrimmages never trigger official JTT history logging
    expect(teamHasLoggableActivity(resynced)).toBe(false);

    // Storage normalization & cloud sanitization preserve practiceMode, practiceSession, and squadTag,
    // while keeping club_practice out of regular teams and stripping legacy per-team 'practice' status.
    const normalized = normalizeState({
      teams: [{ ...teamA, seasonStatus: 'practice' }, teamB, resynced],
      activeTeamId: teamA.id,
      practiceMode: true,
      practiceSession: resynced,
      syncCode: 'PRAC',
      templates: { availability: '', followup: '', lineup: '' },
      coachContacts: []
    });
    expect(normalized.practiceMode).toBe(true);
    expect(normalized.teams.map((t) => t.id)).toEqual(['team-a', 'team-b']);
    expect(normalized.teams[0].seasonStatus).toBeUndefined();
    expect(normalized.practiceSession?.id).toBe(CLUB_PRACTICE_TEAM_ID);
    expect(normalized.practiceSession?.seasonStatus).toBe('practice');
    expect(normalized.practiceSession?.players.find((p) => p.name === 'Alex Morgan')?.squadTag).toBe(
      "14's - Baseline Club · 14's - Green Aces"
    );

    const sanitized = sanitizeStateForCloud(normalized);
    expect(sanitized.practiceMode).toBe(true);
    expect(sanitized.practiceSession?.id).toBe(CLUB_PRACTICE_TEAM_ID);
    expect(sanitized.practiceSession?.players.find((p) => p.name === 'Devon Patel')?.squadTag).toBe(
      "14's - Green Aces"
    );

    // Workspace meta signature reflects practiceMode toggle for Head Coach (owner)
    expect(computeWorkspaceMetaSignature(normalized, true)).not.toBe(
      computeWorkspaceMetaSignature({ ...normalized, practiceMode: false }, true)
    );
    expect(computeWorkspaceMetaSignature(normalized, false)).toBe('editor');

    // Templates & coach text adapt cleanly when opponent is blank vs custom and show Side A vs Side B
    expect(applyTemplateTags('Match: [Opponent] on [Date]', withExistingProgress)).toBe(
      'Match: Practice Match Play on 2026-06-14'
    );
    const coachText = buildCoachTextMessage(resynced);
    expect(coachText).toContain('Practice Lineup for 2026-06-14');
    expect(coachText).toContain(' vs ');
    const scrimmageTeam: Team = {
      ...withExistingProgress,
      matchInfo: { ...baseMatchInfo, opponent: 'Intra-Squad Blue' }
    };
    expect(applyTemplateTags('Match: [Opponent]', scrimmageTeam)).toBe('Match: Intra-Squad Blue');

    // Mix Pairings rotates partners away from previous head-to-head doubles pairs while obeying availability windows
    let seed = 42;
    const seededRng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const sixPlayers = withExistingProgress.players.slice(0, 6);
    const sixPlayerPractice: Team = {
      ...withExistingProgress,
      players: sixPlayers,
      courts: [
        {
          id: 'c1',
          type: 'Doubles',
          label: 'Doubles #1',
          timeSlot: '1st Hr',
          slots: [sixPlayers[0].id, sixPlayers[1].id, sixPlayers[2].id, sixPlayers[3].id],
          oppNames: ['', ''],
          ourScore: '',
          oppScore: '',
          ourTb: '',
          oppTb: '',
          showTb: false
        },
        {
          id: 'c2',
          type: 'Singles',
          label: 'Singles #1',
          timeSlot: '2nd Hr',
          slots: [sixPlayers[4].id, sixPlayers[5].id],
          oppNames: [''],
          ourScore: '',
          oppScore: '',
          ourTb: '',
          oppTb: '',
          showTb: false
        }
      ]
    };
    const mixed = buildAutoFilledCourts(sixPlayerPractice, { shufflePairings: true, rng: seededRng });
    expect(mixed.filledSlots).toBe(6);
    expect(mixed.distinctPlayersScheduled).toBe(6);

    const wave1Courts = mixed.courts.filter((c) => c.timeSlot === '1st Hr');
    const wave2Courts = mixed.courts.filter((c) => c.timeSlot === '2nd Hr');
    const wave1Ids = wave1Courts.flatMap((c) => c.slots);
    const wave2Ids = wave2Courts.flatMap((c) => c.slots);

    expect(new Set(wave1Ids).size).toBe(wave1Ids.length);
    expect(new Set(wave2Ids).size).toBe(wave2Ids.length);
    const caseyId = sixPlayerPractice.players.find((p) => p.name === 'Casey Kim')!.id;
    const ellisId = sixPlayerPractice.players.find((p) => p.name === 'Ellis Brooks')!.id;
    expect(wave2Ids).not.toContain(caseyId);
    expect(wave1Ids).not.toContain(ellisId);

    const prevPair1 = [sixPlayers[0].id, sixPlayers[1].id].sort().join('|');
    const prevPair2 = [sixPlayers[2].id, sixPlayers[3].id].sort().join('|');
    const nextSideA = [wave1Courts[0].slots[0], wave1Courts[0].slots[1]].sort().join('|');
    const nextSideB = [wave1Courts[0].slots[2], wave1Courts[0].slots[3]].sort().join('|');
    expect([nextSideA, nextSideB]).not.toContain(prevPair1);
    expect([nextSideA, nextSideB]).not.toContain(prevPair2);
  });

  it('programs head-to-head practice match counts for 20+ players (4 per Doubles, 2 per Singles)', () => {
    expect(buildSuggestedPracticeSetup(24, 'doubles', true)).toEqual({
      firstHrDoubles: 6,
      firstHrSingles: 0,
      secondHrDoubles: 6,
      secondHrSingles: 0
    });

    expect(buildSuggestedPracticeSetup(22, 'doubles', true)).toEqual({
      firstHrDoubles: 5,
      firstHrSingles: 1,
      secondHrDoubles: 5,
      secondHrSingles: 1
    });

    const mixed20 = buildSuggestedPracticeSetup(20, 'mixed', true);
    expect(mixed20).toEqual({
      firstHrDoubles: 5,
      firstHrSingles: 0,
      secondHrDoubles: 0,
      secondHrSingles: 10
    });

    const existing: Court[] = [
      {
        id: 'keep-d1',
        label: 'Doubles #1',
        type: 'Doubles',
        timeSlot: '1st Hr',
        slots: ['p1', 'p2'],
        oppNames: ['', ''],
        ourScore: '6',
        oppScore: '4',
        ourTb: '',
        oppTb: '',
        showTb: false
      },
      {
        id: 'keep-s1',
        label: 'Singles #1',
        type: 'Singles',
        timeSlot: '2nd Hr',
        slots: ['p3'],
        oppNames: [''],
        ourScore: '',
        oppScore: '',
        ourTb: '',
        oppTb: '',
        showTb: false
      }
    ];

    const expanded = buildConfiguredCourts(
      existing,
      {
        firstHrDoubles: 6,
        firstHrSingles: 0,
        secondHrDoubles: 6,
        secondHrSingles: 0
      },
      true
    );

    expect(expanded).toHaveLength(12);
    expect(getCourtSetupCounts(expanded)).toEqual({
      firstHrDoubles: 6,
      firstHrSingles: 0,
      secondHrDoubles: 6,
      secondHrSingles: 0
    });
    expect(expanded[0].id).toBe('keep-d1');
    expect(expanded[0].slots).toEqual(['p1', 'p2', '', '']);
    expect(expanded[0].ourScore).toBe('6');
    expect(expanded[0].label).toBe('Doubles #1');
    expect(expanded[11].label).toBe('Doubles #12');
    expect(expanded[11].slots).toHaveLength(4);
    expect(expanded[11].timeSlot).toBe('2nd Hr');

    const capped = buildConfiguredCourts(
      existing,
      {
        firstHrDoubles: 20,
        firstHrSingles: 5,
        secondHrDoubles: 20,
        secondHrSingles: 5
      },
      true
    );
    expect(capped).toHaveLength(MAX_TEAM_COURTS);

    const players: Player[] = Array.from({ length: 24 }, (_, idx) => ({
      id: `p${idx + 1}`,
      name: `Player ${idx + 1}`,
      gender: idx % 2 === 0 ? 'M' : 'F',
      status: 'in',
      available: true,
      parentPhone: ''
    }));

    const practiceTeam: Team = {
      id: CLUB_PRACTICE_TEAM_ID,
      name: 'Club Practice',
      matchInfo: { ...baseMatchInfo },
      players,
      courts: expanded,
      history: []
    };

    const filled = buildAutoFilledCourts(practiceTeam, { shufflePairings: true });
    expect(filled.courts).toHaveLength(12);
    expect(filled.distinctPlayersScheduled).toBe(24);

    const firstWaveIds = filled.courts
      .filter((c) => c.timeSlot === '1st Hr')
      .flatMap((c) => c.slots);
    const secondWaveIds = filled.courts
      .filter((c) => c.timeSlot === '2nd Hr')
      .flatMap((c) => c.slots);
    expect(firstWaveIds).toHaveLength(24);
    expect(secondWaveIds).toHaveLength(24);
    expect(new Set(firstWaveIds).size).toBe(24);
    expect(new Set(secondWaveIds).size).toBe(24);
  });
});

describe('practicePools (3-round matchplay)', () => {
  const makePracticeTeam = (players: Player[], overrides: Partial<Team> = {}): Team => ({
    id: CLUB_PRACTICE_TEAM_ID,
    name: 'Club Practice',
    mode: 'practice',
    matchInfo: {
      date: 'Sun, Nov 22',
      opponent: '',
      location: 'Club Courts',
      homeAway: 'Home',
      checkInTime: '3:00 PM',
      doublesTime: '3:30 PM',
      singlesTime: '4:00 PM',
      locked: false,
      lineupLocked: false
    },
    players,
    courts: [],
    history: [],
    deletedHistory: [],
    ...overrides
  });

  it('computes 3:00 / 3:30 / 4:00 / 4:30 -> 5:00 PM round schedule by default', () => {
    const team = makePracticeTeam([]);
    const times = getPracticeRoundTimes(team);
    expect(times.warmup).toBe('3:00 PM');
    expect(times.r1).toBe('3:30 PM');
    expect(times.r2).toBe('4:00 PM');
    expect(times.r3).toBe('4:30 PM');
    expect(times.end).toBe('5:00 PM');
  });

  it('builds a 4-player Doubles pool with 3 unique partners and 0 sit-outs across 3 rounds', () => {
    const players = [
      { ...makePlayer('p1', 'Alex One', 'in'), practicePool: 'Pool A' },
      { ...makePlayer('p2', 'Blake Two', 'in'), practicePool: 'Pool A' },
      { ...makePlayer('p3', 'Casey Three', 'in'), practicePool: 'Pool A' },
      { ...makePlayer('p4', 'Drew Four', 'in'), practicePool: 'Pool A' }
    ];
    const team = makePracticeTeam(players);
    const { courts } = buildPracticePoolCourts(team);

    expect(courts).toHaveLength(3);
    expect(courts.map((c) => c.timeSlot)).toEqual(['1st Hr', '2nd Hr', '3rd Hr']);
    expect(courts.map((c) => c.roundTime)).toEqual(['3:30 PM', '4:00 PM', '4:30 PM']);
    expect(courts.every((c) => c.poolName === 'Pool A' && c.type === 'Doubles')).toBe(true);

    const partnerPairs = new Set<string>();
    courts.forEach((c) => {
      const [a, b, cId, d] = c.slots;
      expect(new Set(c.slots).size).toBe(4);
      partnerPairs.add([a, b].sort().join('::'));
      partnerPairs.add([cId, d].sort().join('::'));
    });
    // 3 rounds x 2 pairs = 6 distinct pairs (every pair of 4 players partners exactly once)
    expect(partnerPairs.size).toBe(6);
  });

  it('builds a 5-player Doubles pool with 1 rotating bye per round and 0 repeat partners', () => {
    const players = ['p1', 'p2', 'p3', 'p4', 'p5'].map((id, i) => ({
      ...makePlayer(id, `Player ${i + 1}`, 'in'),
      practicePool: 'Pool A'
    }));
    const team = makePracticeTeam(players);
    const built = buildPracticePoolCourts(team);
    const updatedTeam: Team = { ...team, players: built.players, courts: built.courts };

    expect(built.courts).toHaveLength(3);
    const byeIds = new Set<string>();
    const partnerPairs = new Set<string>();

    for (const slot of ['1st Hr', '2nd Hr', '3rd Hr'] as const) {
      const byes = getPracticePoolByes(updatedTeam, 'Pool A', slot);
      expect(byes).toHaveLength(1);
      byeIds.add(byes[0].id);
      const court = built.courts.find((c) => c.timeSlot === slot)!;
      partnerPairs.add([court.slots[0], court.slots[1]].sort().join('::'));
      partnerPairs.add([court.slots[2], court.slots[3]].sort().join('::'));
    }

    expect(byeIds.size).toBe(3); // 3 different players rotate through the bye
    expect(partnerPairs.size).toBe(6); // 0 repeated partner pairs
  });

  it('builds a 6-player pool with 1 Doubles + 1 Singles per round so all 6 play all 3 rounds', () => {
    const players = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((id, i) => ({
      ...makePlayer(id, `Player ${i + 1}`, 'in'),
      practicePool: 'Pool A'
    }));
    const team = makePracticeTeam(players);
    const built = buildPracticePoolCourts(team);
    const updatedTeam: Team = { ...team, players: built.players, courts: built.courts };

    expect(built.courts).toHaveLength(6); // 2 courts x 3 rounds
    for (const slot of ['1st Hr', '2nd Hr', '3rd Hr'] as const) {
      const roundCourts = built.courts.filter((c) => c.timeSlot === slot);
      expect(roundCourts).toHaveLength(2);
      expect(roundCourts.filter((c) => c.type === 'Doubles')).toHaveLength(1);
      expect(roundCourts.filter((c) => c.type === 'Singles')).toHaveLength(1);
      const activeIds = roundCourts.flatMap((c) => c.slots);
      expect(new Set(activeIds).size).toBe(6);
      expect(getPracticePoolByes(updatedTeam, 'Pool A', slot)).toHaveLength(0);
    }
  });

  it('supports a 4-player Singles pool where every player faces every other player once', () => {
    const players = ['p1', 'p2', 'p3', 'p4'].map((id, i) => ({
      ...makePlayer(id, `Singles ${i + 1}`, 'in'),
      practicePool: 'Pool A'
    }));
    const team = makePracticeTeam(players);
    const built = buildPracticePoolCourts(team, { poolFormats: { 'Pool A': 'Singles' } });

    expect(built.courts).toHaveLength(6); // 2 singles courts x 3 rounds
    expect(built.courts.every((c) => c.type === 'Singles')).toBe(true);
    const matchups = new Set(built.courts.map((c) => [...c.slots].sort().join('::')));
    expect(matchups.size).toBe(6);
  });

  it('groups by JTT squad into competitive pools and tracks live pool standings', () => {
    const players: Player[] = [
      { ...makePlayer('a1', 'Liam A', 'in'), squadTag: '14U' },
      { ...makePlayer('a2', 'Noah A', 'in'), squadTag: '14U' },
      { ...makePlayer('a3', 'Emma A', 'in'), squadTag: '14U' },
      { ...makePlayer('a4', 'Mia A', 'in'), squadTag: '14U' },
      { ...makePlayer('b1', 'Leo B', 'in'), squadTag: '18U' },
      { ...makePlayer('b2', 'Zoe B', 'in'), squadTag: '18U' },
      { ...makePlayer('b3', 'Eli B', 'in'), squadTag: '18U' },
      { ...makePlayer('b4', 'Ava B', 'in'), squadTag: '18U' }
    ];
    const assigned = assignSuggestedPracticePools(players, 'by-squad');
    const poolAIds = assigned.filter((p) => p.practicePool === 'Group A').map((p) => p.id);
    const poolBIds = assigned.filter((p) => p.practicePool === 'Group B').map((p) => p.id);
    expect(poolAIds).toEqual(['a1', 'a2', 'a3', 'a4']);
    expect(poolBIds).toEqual(['b1', 'b2', 'b3', 'b4']);

    const team = makePracticeTeam(assigned);
    const built = buildPracticePoolCourts(team);
    const scoredCourts = built.courts.map((c) => {
      if (c.poolName === 'Group A' && c.timeSlot === '1st Hr') {
        return { ...c, ourScore: '4', oppScore: '2' };
      }
      if (c.poolName === 'Group A' && c.timeSlot === '2nd Hr') {
        return { ...c, ourScore: '4', oppScore: '1' };
      }
      return c;
    });

    const stats = computePracticeScorecardStats({
      ...team,
      players: built.players,
      courts: scoredCourts
    });

    expect(stats.totalMatches).toBe(6);
    expect(stats.completedMatches).toBe(2);
    expect(stats.roundStats).toHaveLength(3);
    expect(stats.roundStats[0].completed).toBe(1);
    expect(stats.roundStats[1].completed).toBe(1);
    expect(stats.roundStats[2].completed).toBe(0);

    const poolAStats = stats.pools.find((p) => p.poolName === 'Group A')!;
    // a1 won both R1 (4-2) and R2 (4-1) -> 8 games won, 2 wins -> #1 in Group A
    expect(poolAStats.standings[0].playerId).toBe('a1');
    expect(poolAStats.standings[0].gamesWon).toBe(8);
    expect(poolAStats.standings[0].matchesCompleted).toBe(2);
    expect(poolAStats.standings[0].scheduledMatches).toBe(3);
  });

  it('formats Practice Matchplay message without JTT wording in ordered group-first format with round above lineup', () => {
    const players = ['p1', 'p2', 'p3', 'p4'].map((id, i) => ({
      ...makePlayer(id, `Player ${i + 1}`, 'in'),
      practicePool: 'Group A'
    }));
    const team = makePracticeTeam(players);
    const built = buildPracticePoolCourts(team);
    const readyTeam: Team = { ...team, players: built.players, courts: built.courts };

    expect(formatPracticeScheduleLine(readyTeam)).toBe(
      'Warmup 3:00 PM · 3 rounds · 30 min each'
    );

    const poolMsg = formatPracticeMatchplayMessage(readyTeam, 'pool');
    expect(poolMsg).not.toContain('JTT Lineup');
    expect(poolMsg).not.toContain('Opponent:');
    expect(poolMsg).toContain('Time: 3:00 - 5:00 PM');
    expect(poolMsg).toContain('Warmup: 3:00 PM');
    expect(poolMsg).not.toContain('30 min');
    expect(poolMsg).not.toContain(PRACTICE_WARMUP_SUMMARY);
    expect(poolMsg).toContain('GROUP A — Court 1\n\nRound 1');
    expect(poolMsg).toMatch(/Round 1\nPlayer \d+ \/ Player \d+\nvs Player \d+ \/ Player \d+/);
    expect(poolMsg).toMatch(/\n\nRound 2\nPlayer \d+ \/ Player \d+\nvs Player \d+ \/ Player \d+/);
    expect(poolMsg).toMatch(/\n\nRound 3\nPlayer \d+ \/ Player \d+\nvs Player \d+ \/ Player \d+/);
    expect(poolMsg).not.toContain('R1 3:30PM');

    const roundMsg = formatPracticeMatchplayMessage(readyTeam, 'round');
    expect(roundMsg).toContain('Round 1\n\nCourt 1 (Group A)\n');
    expect(roundMsg).toContain('──────────');
    expect(roundMsg).toContain('Round 2\n\nCourt 1 (Group A)\n');
    expect(roundMsg).toContain('Round 3\n\nCourt 1 (Group A)\n');
  });

  it('auto-upgrades legacy JTT/2:45 PM times on existing Practice sessions while preserving custom edits', () => {
    const legacyPractice: Team = {
      ...makePracticeTeam([]),
      matchInfo: {
        ...baseMatchInfo,
        checkInTime: '3:45 PM',
        doublesTime: '4:00 PM',
        singlesTime: '5:00 PM'
      }
    };
    expect(formatPracticeScheduleLine(legacyPractice)).toBe(
      'Warmup 3:00 PM · 3 rounds · 30 min each'
    );
    expect(getPracticeRoundTimes(legacyPractice)).toMatchObject({
      warmup: '3:00 PM',
      r1: '3:30 PM',
      r2: '4:00 PM',
      r3: '4:30 PM'
    });

    const stale245Practice: Team = {
      ...makePracticeTeam([]),
      matchInfo: {
        ...baseMatchInfo,
        checkInTime: '2:45 PM',
        doublesTime: '3:00 PM',
        singlesTime: '4:00 PM'
      }
    };
    expect(formatPracticeScheduleLine(stale245Practice)).toBe(
      'Warmup 3:00 PM · 3 rounds · 30 min each'
    );
    const healed = normalizeState({
      activeTeamId: 'team-1',
      teams: [makeTeam()],
      practiceSession: stale245Practice
    });
    expect(healed.practiceSession?.matchInfo.checkInTime).toBe('3:00 PM');
    expect(healed.practiceSession?.matchInfo.doublesTime).toBe('3:30 PM');
    expect(healed.practiceSession?.matchInfo.singlesTime).toBe('4:00 PM');

    // Stale court.roundTime values (e.g. 4:00 PM / 5:00 PM / 6:00 PM) from an earlier build
    // must never contradict the active 3:30 / 4:00 / 4:30 schedule
    const players = ['p1', 'p2', 'p3', 'p4'].map((id, i) => ({
      ...makePlayer(id, `Player ${i + 1}`, 'in'),
      practicePool: 'Pool A'
    }));
    const built = buildPracticePoolCourts(makePracticeTeam(players));
    const staleCourtsTeam: Team = {
      ...makePracticeTeam(built.players),
      matchInfo: {
        ...baseMatchInfo,
        checkInTime: '2:45 PM',
        doublesTime: '3:30 PM',
        singlesTime: '4:00 PM'
      },
      courts: built.courts.map((c) => ({
        ...c,
        roundTime: c.timeSlot === '1st Hr' ? '4:00 PM' : c.timeSlot === '2nd Hr' ? '5:00 PM' : '6:00 PM'
      }))
    };
    expect(formatPracticeScheduleLine(staleCourtsTeam)).toBe(
      'Warmup 3:00 PM · 3 rounds · 30 min each'
    );
    expect(formatPracticeRoundStamp(staleCourtsTeam, '1st Hr', staleCourtsTeam.courts[0])).toBe('Round 1');
    expect(formatPracticeRoundStamp(staleCourtsTeam, '2nd Hr', staleCourtsTeam.courts[1])).toBe('Round 2');
    expect(formatPracticeRoundStamp(staleCourtsTeam, '3rd Hr', staleCourtsTeam.courts[2])).toBe('Round 3');

    const healedStale = normalizeState({
      activeTeamId: 'team-1',
      teams: [makeTeam()],
      practiceSession: staleCourtsTeam
    });
    expect(healedStale.practiceSession?.courts[0].roundTime).toBe('3:30 PM');
    expect(healedStale.practiceSession?.courts[1].roundTime).toBe('4:00 PM');
    expect(healedStale.practiceSession?.courts[2].roundTime).toBe('4:30 PM');

    const customPractice: Team = {
      ...makePracticeTeam([]),
      matchInfo: {
        ...baseMatchInfo,
        checkInTime: '3:00 - 3:15 PM',
        doublesTime: '3:30 PM',
        singlesTime: '4:00 PM'
      }
    };
    expect(formatPracticeScheduleLine(customPractice)).toBe(
      'Warmup 3:00 - 3:15 PM · 3 rounds · 30 min each'
    );

    const clearedWarmupPractice: Team = {
      ...makePracticeTeam([]),
      matchInfo: {
        ...baseMatchInfo,
        checkInTime: '',
        doublesTime: '3:30 PM',
        singlesTime: '4:00 PM'
      }
    };
    expect(formatPracticeScheduleLine(clearedWarmupPractice)).toBe(
      '3 rounds · 30 min each'
    );
  });

  it('preserves practicePool (migrating legacy Pool A -> Group A), 3rd Hr, poolName, and roundTime through normalizeState and cloud sanitization', () => {
    const players = ['p1', 'p2', 'p3', 'p4'].map((id, i) => ({
      ...makePlayer(id, `Player ${i + 1}`, 'in'),
      practicePool: 'Pool A'
    }));
    const team = makePracticeTeam(players);
    const built = buildPracticePoolCourts(team);
    const practiceSession: Team = { ...team, players: built.players, courts: built.courts };

    const normalized = normalizeState({
      activeTeamId: 'team-1',
      teams: [makeTeam()],
      practiceSession
    });
    expect(normalized.practiceSession?.players[0].practicePool).toBe('Group A');
    expect(normalized.practiceSession?.courts[2].timeSlot).toBe('3rd Hr');
    expect(normalized.practiceSession?.courts[2].poolName).toBe('Group A');
    expect(normalized.practiceSession?.courts[2].roundTime).toBe('4:30 PM');

    const sanitized = sanitizeStateForCloud(normalized);
    expect(sanitized.practiceSession?.players[0].practicePool).toBe('Group A');
    expect(sanitized.practiceSession?.courts[2].timeSlot).toBe('3rd Hr');
    expect(sanitized.practiceSession?.courts[2].poolName).toBe('Group A');
    expect(sanitized.practiceSession?.courts[2].roundTime).toBe('4:30 PM');
  });

  it('harvests shared Club Roster contacts, persists them across empty JTT seasons, and applies saved Matchplay presets', () => {
    const teamA = makeTeam({
      id: 'team-a',
      name: '12U Green',
      players: [
        { ...makePlayer('p1', 'Maya Lin', 'in'), parentPhone: '555-100-2000' },
        { ...makePlayer('p2', 'Leo Park', 'in'), parentPhone: '555-300-4000' }
      ]
    });

    const normalized = normalizeState({
      activeTeamId: 'team-a',
      teams: [teamA],
      matchplayPreset: {
        ...DEFAULT_MATCHPLAY_PRESET,
        sessionLabel: 'Friday Matchplay',
        location: 'North Courts',
        warmupTime: '3:00 - 3:15 PM',
        r1Time: '3:30 PM',
        r2Time: '4:00 PM',
        r3Time: '4:30 PM',
        poolStyle: 'mix-all',
        messageGroupBy: 'round'
      }
    });

    expect(normalized.clubRoster?.length).toBe(2);
    expect(normalized.clubRoster?.[0].parentPhone).toBe('(555) 100-2000');
    expect(normalized.matchplayPreset?.sessionLabel).toBe('Friday Matchplay');
    expect(normalized.matchplayPreset?.poolStyle).toBe('mix-all');
    expect(normalized.matchplayPreset?.messageGroupBy).toBe('round');

    // Merge a second phone for an existing player without losing the first
    const updatedRoster = upsertPlayersIntoClubRoster(
      normalized.clubRoster,
      [{ ...makePlayer('p1-copy', 'Maya Lin', 'pending'), parentPhone: '555-999-8888' }],
      '14U Gold'
    );
    expect(updatedRoster.length).toBe(2);
    expect(updatedRoster[0].parentPhones).toEqual(['(555) 100-2000', '(555) 999-8888']);

    // Even when 0 active JTT teams remain, Matchplay builds its roster from clubRoster & applies saved preset
    const sessionFromEmpty = buildClubPracticeSession(
      [],
      null,
      updatedRoster,
      normalized.matchplayPreset
    );
    expect(sessionFromEmpty.players.length).toBe(2);
    expect(sessionFromEmpty.players[0].parentPhones).toEqual(['(555) 100-2000', '(555) 999-8888']);
    expect(sessionFromEmpty.matchInfo.opponent).toBe('Friday Matchplay');
    expect(sessionFromEmpty.matchInfo.location).toBe('North Courts');
    expect(sessionFromEmpty.matchInfo.checkInTime).toBe('3:00 - 3:15 PM');

    // Cloud sanitization preserves both clubRoster and matchplayPreset
    const cloudClean = sanitizeStateForCloud({
      ...normalized,
      teams: [],
      activeTeamId: '',
      clubRoster: updatedRoster
    });
    expect(cloudClean.clubRoster?.length).toBe(2);
    expect(cloudClean.matchplayPreset?.sessionLabel).toBe('Friday Matchplay');
    expect(cloudClean.matchplayPreset?.messageGroupBy).toBe('round');
  });

  it('supports custom Matchplay message templates while cleanly omitting blank Location lines', () => {
    const players = ['p1', 'p2', 'p3', 'p4'].map((id, i) => ({
      ...makePlayer(id, `Player ${i + 1}`, 'in'),
      practicePool: 'Pool A'
    }));
    const base = makePracticeTeam(players);
    const built = buildPracticePoolCourts(base);
    const readyTeam: Team = {
      ...base,
      matchInfo: {
        ...base.matchInfo,
        opponent: 'Friday Matchplay',
        date: 'Fri, May 1',
        location: ''
      },
      players: built.players,
      courts: built.courts
    };

    const customTpl = [
      'Tennis Matchplay — [Title]',
      'Date: [Date]',
      'Location: [Location]',
      'Times: [Schedule]',
      '',
      '[Pools]',
      '',
      'Bring water!'
    ].join('\n');

    const msg = formatPracticeMatchplayMessage(readyTeam, 'pool', customTpl);
    expect(msg).toContain('Tennis Matchplay — Friday Matchplay');
    expect(msg).toContain('Date: Fri, May 1');
    expect(msg).not.toContain('Location:');
    expect(msg).toContain('Times: Warmup 3:00 PM · 3 rounds · 30 min each');
    expect(msg).toContain('GROUP A — Court 1');
    expect(msg).toContain('Bring water!');
  });

  it('renders Matchplay Check-In Availability and Follow-Up templates matching Matchplay Details fields 1-to-1', () => {
    const players = [makePlayer('p1', 'Jordan Ellis', 'pending')];
    const base = makePracticeTeam(players);
    const mpTeam: Team = {
      ...base,
      matchInfo: {
        ...base.matchInfo,
        date: 'Sun, Dec 20',
        opponent: 'Sunday Matchplay',
        location: 'KCRC Merriam',
        homeAway: 'Home',
        checkInTime: '3:00 - 3:15 PM',
        doublesTime: '3:30 PM',
        singlesTime: '4:00 PM'
      },
      courts: [
        {
          id: 'c3',
          type: 'Doubles',
          label: 'Court 1',
          timeSlot: '3rd Hr',
          roundTime: '4:30 PM',
          slots: ['', '', '', ''],
          oppNames: ['', ''],
          ourScore: '',
          oppScore: '',
          ourTb: '',
          oppTb: '',
          showTb: false
        }
      ]
    };

    const avail = applyTemplateTags(DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE, mpTeam);
    expect(avail).toContain('Sunday Matchplay — Sun, Dec 20');
    expect(avail).toContain('Location: KCRC Merriam');
    expect(avail).not.toContain('(Home)');
    expect(avail).toContain('Time: 3:00 - 5:00 PM');
    expect(avail).not.toContain('Warmup:');
    expect(avail).not.toContain('Rounds:');
    expect(avail).toContain('set the groups.');
    expect(avail).not.toContain('pools');
    expect(avail).not.toContain('JTT');
    expect(avail).not.toContain('Opponent:');
    expect(avail).not.toContain('Doubles:');
    expect(avail).not.toContain('Singles:');

    // Explicit startTime, endTime, and roundCount override derived defaults
    const customWindowTeam: Team = {
      ...mpTeam,
      matchInfo: {
        ...mpTeam.matchInfo,
        startTime: '1:00 PM',
        endTime: '2:30 PM',
        roundCount: 2
      }
    };
    const customWindowAvail = applyTemplateTags(DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE, customWindowTeam);
    expect(customWindowAvail).toContain('Time: 1:00 - 2:30 PM');
    expect(applyTemplateTags('[Rounds]', customWindowTeam)).toBe('R1 1:30 PM · R2 2:00 PM');
    expect(getPracticeRoundTimes(customWindowTeam).roundDurationMinutes).toBe(30);

    // Explicit warmup window (e.g. 3:00 - 3:15 PM) accurately derives each round duration & start times
    const shortWarmupTeam: Team = {
      ...mpTeam,
      matchInfo: {
        ...mpTeam.matchInfo,
        startTime: '3:00 PM',
        endTime: '5:00 PM',
        checkInTime: '3:00 - 3:15 PM',
        roundCount: 3
      }
    };
    const shortWarmupTimes = getPracticeRoundTimes(shortWarmupTeam);
    expect(shortWarmupTimes.roundDurationMinutes).toBe(35);
    expect(shortWarmupTimes.r1).toBe('3:15 PM');
    expect(shortWarmupTimes.r2).toBe('3:50 PM');
    expect(shortWarmupTimes.r3).toBe('4:25 PM');
    expect(applyTemplateTags('[Rounds]', shortWarmupTeam)).toBe('R1 3:15 PM · R2 3:50 PM · R3 4:25 PM');

    const followup = applyTemplateTags(DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE, mpTeam);
    expect(followup).toContain('Sunday Matchplay Reminder — Sun, Dec 20');
    expect(followup).toContain('set the groups.');
    expect(followup).not.toContain('pools');
    expect(followup).not.toContain('JTT');

    // Legacy untouched availability templates automatically upgrade to the clean Time: [Time] default
    const upgraded = normalizeState({
      teams: [],
      activeTeamId: '',
      matchplayPreset: {
        ...DEFAULT_MATCHPLAY_PRESET,
        availabilityTemplate: LEGACY_DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATES[1],
        followupTemplate: LEGACY_DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATES[0]
      }
    });
    expect(upgraded.matchplayPreset?.availabilityTemplate).toBe(DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE);
    expect(upgraded.matchplayPreset?.followupTemplate).toBe(DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE);

    // Blank location is cleanly omitted while Time still derives from round schedule
    const minimalTeam: Team = {
      ...mpTeam,
      matchInfo: {
        ...mpTeam.matchInfo,
        location: '',
        checkInTime: ''
      }
    };
    const minimalAvail = applyTemplateTags(DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE, minimalTeam);
    expect(minimalAvail).not.toContain('Location:');
    expect(minimalAvail).toContain('Time: 3:30 - 5:00 PM');

    // Custom Matchplay check-in templates and start/end/roundCount survive normalizeState and sanitizeStateForCloud
    const customAvail = 'Custom [Session] on [Date] at [Warmup] ([R1]/[R2]/[R3])';
    const customFollowup = 'Custom reminder for [Session]';
    const normalized = normalizeState({
      teams: [],
      activeTeamId: '',
      matchplayPreset: {
        ...DEFAULT_MATCHPLAY_PRESET,
        startTime: '2:00 PM',
        endTime: '4:00 PM',
        roundCount: 2,
        availabilityTemplate: customAvail,
        followupTemplate: customFollowup
      }
    });
    expect(normalized.matchplayPreset?.availabilityTemplate).toBe(customAvail);
    expect(normalized.matchplayPreset?.followupTemplate).toBe(customFollowup);
    expect(normalized.matchplayPreset?.startTime).toBe('2:00 PM');
    expect(normalized.matchplayPreset?.endTime).toBe('4:00 PM');
    expect(normalized.matchplayPreset?.roundCount).toBe(2);

    const cloudClean = sanitizeStateForCloud(normalized);
    expect(cloudClean.matchplayPreset?.availabilityTemplate).toBe(customAvail);
    expect(cloudClean.matchplayPreset?.followupTemplate).toBe(customFollowup);
    expect(cloudClean.matchplayPreset?.startTime).toBe('2:00 PM');
    expect(cloudClean.matchplayPreset?.endTime).toBe('4:00 PM');
    expect(cloudClean.matchplayPreset?.roundCount).toBe(2);
  });

  it('auto-resolves each player or sibling household groups and filters Matchplay messages cleanly', () => {
    const players: Player[] = [
      { ...makePlayer('a1', 'Liam A', 'in'), practicePool: 'Group A' },
      { ...makePlayer('a2', 'Noah A', 'in'), practicePool: 'Group A' },
      { ...makePlayer('a3', 'Emma A', 'in'), practicePool: 'Group A' },
      { ...makePlayer('a4', 'Mia A', 'in'), practicePool: 'Group A' },
      { ...makePlayer('b1', 'Leo B', 'in'), practicePool: 'Group B' },
      { ...makePlayer('b2', 'Zoe B', 'in'), practicePool: 'Group B' },
      { ...makePlayer('b3', 'Eli B', 'in'), practicePool: 'Group B' },
      { ...makePlayer('b4', 'Ava B', 'in'), practicePool: 'Group B' },
      { ...makePlayer('u1', 'Sam Pending', 'pending') },
      { ...makePlayer('o1', 'Pat Out', 'out'), practicePool: 'Group A' }
    ];
    const base = makePracticeTeam(players);
    const built = buildPracticePoolCourts(base);
    const team: Team = { ...base, players: built.players, courts: built.courts };

    // Single player gets only their group
    expect(getPlayerPracticeGroups(team, [team.players[0]])).toEqual(['Group A']);
    expect(getPlayerPracticeGroups(team, [team.players[4]])).toEqual(['Group B']);

    // Sibling household spanning Group A and Group B gets both in sorted order
    expect(getPlayerPracticeGroups(team, [team.players[4], team.players[0]])).toEqual([
      'Group A',
      'Group B'
    ]);

    // Pending unassigned player and OUT player return empty group list
    expect(getPlayerPracticeGroups(team, [team.players[8]])).toEqual([]);
    expect(getPlayerPracticeGroups(team, [team.players[9]])).toEqual([]);

    // Filtered By Group message contains ONLY Group A
    const groupAMsg = formatPracticeMatchplayMessage(team, 'pool', undefined, ['Group A']);
    expect(groupAMsg).toContain('GROUP A — Court 1');
    expect(groupAMsg).toContain('Liam A');
    expect(groupAMsg).not.toContain('GROUP B');
    expect(groupAMsg).not.toContain('Leo B');
    expect(groupAMsg).toContain('Warmup: 3:00 PM');

    // Filtered By Round message contains ONLY Group B courts
    const groupBRoundMsg = formatPracticeMatchplayMessage(team, 'round', undefined, ['Group B']);
    expect(groupBRoundMsg).toContain('Round 1\n\nCourt 2 (Group B)\n');
    expect(groupBRoundMsg).toContain('Leo B');
    expect(groupBRoundMsg).not.toContain('Group A');
    expect(groupBRoundMsg).not.toContain('Liam A');

    // Sibling household filter includes both Group A and Group B with clean divider
    const siblingMsg = formatPracticeMatchplayMessage(team, 'pool', undefined, ['Group A', 'Group B']);
    expect(siblingMsg).toContain('GROUP A — Court 1');
    expect(siblingMsg).toContain('──────────');
    expect(siblingMsg).toContain('GROUP B — Court 2');
  });

  it('enforces maxCourts in both Singles and Doubles and preserves manual group counts across format/court changes', () => {
    // 17 IN in Singles with maxCourts = 4: 4 groups, capped at 4 simultaneous Singles courts (1 per group)
    const singlesCappedPlan = suggestPracticeGroupPlan(17, {
      defaultFormat: 'Singles',
      maxCourts: 4,
      targetGroupCount: 4
    });
    expect(singlesCappedPlan.effectiveGroups).toBe(4);
    expect(singlesCappedPlan.courtsNeeded).toBe(4);
    expect(singlesCappedPlan.rawCourtsNeeded).toBe(8);
    expect(singlesCappedPlan.cappedByCourts).toBe(true);
    expect(singlesCappedPlan.poolCourtCaps).toEqual([1, 1, 1, 1]);

    // Changing from Doubles to Singles or adjusting maxCourts honors targetGroupCount cleanly
    const players17 = Array.from({ length: 17 }, (_, i) =>
      makePlayer(`p${i + 1}`, `Player ${i + 1}`, 'in')
    );
    const baseTeam = makePracticeTeam(players17);
    const builtSingles = buildPracticePoolCourts(baseTeam, {
      defaultFormat: 'Singles',
      targetGroupCount: 4,
      maxCourts: 4,
      ignoreExistingCourtFormats: true
    });
    expect(builtSingles.poolNames).toHaveLength(4);
    expect(builtSingles.courts.every((c) => c.type === 'Singles')).toBe(true);
    for (const slot of ['1st Hr', '2nd Hr', '3rd Hr'] as const) {
      const roundCourts = builtSingles.courts.filter((c) => c.timeSlot === slot);
      expect(roundCourts).toHaveLength(4);
      const uniquePlayers = new Set(roundCourts.flatMap((c) => c.slots));
      expect(uniquePlayers.size).toBe(8);
    }

    // 17 IN in Doubles with maxCourts = 2 and manual 4 groups: rotates groups so simultaneous courts stay <= 2
    const rotatedPlan = suggestPracticeGroupPlan(17, {
      defaultFormat: 'Doubles',
      maxCourts: 2,
      targetGroupCount: 4
    });
    expect(rotatedPlan.courtsNeeded).toBe(2);
    expect(rotatedPlan.groupsExceedCourts).toBe(true);
    expect(rotatedPlan.cappedByCourts).toBe(true);

    const builtRotated = buildPracticePoolCourts(baseTeam, {
      defaultFormat: 'Doubles',
      targetGroupCount: 4,
      maxCourts: 2,
      ignoreExistingCourtFormats: true
    });
    for (const slot of ['1st Hr', '2nd Hr', '3rd Hr'] as const) {
      const roundCourts = builtRotated.courts.filter((c) => c.timeSlot === slot);
      expect(roundCourts.length).toBeLessThanOrEqual(2);
    }

    // 6-player Doubles pool capped at 1 court plays 1 Doubles court per round (not 1D + 1S)
    const players6 = Array.from({ length: 6 }, (_, i) => ({
      ...makePlayer(`d${i + 1}`, `Doubles ${i + 1}`, 'in'),
      practicePool: 'Group A'
    }));
    const builtCappedDoubles = buildPracticePoolCourts(makePracticeTeam(players6), {
      defaultFormat: 'Doubles',
      maxCourts: 1
    });
    expect(builtCappedDoubles.courts).toHaveLength(3);
    expect(builtCappedDoubles.courts.every((c) => c.type === 'Doubles')).toBe(true);
    expect(describePracticePoolPlan(6, 'Doubles', 3, 1)).toBe(
      '1 Doubles court · 3 rounds · 2 rotating byes'
    );
    expect(describePracticePoolPlan(4, 'Singles', 3, 1)).toBe(
      '1 Singles court · 3 rounds · 2 rotating byes'
    );

    // Rebuilding from scratch in Singles ignores stale empty Doubles courts on the team
    const staleEmptyDoublesTeam: Team = {
      ...makePracticeTeam(players17),
      courts: [
        {
          id: 'stale-1',
          type: 'Doubles',
          label: 'Court 1 · Doubles',
          timeSlot: '1st Hr',
          slots: ['', '', '', ''],
          oppNames: ['', ''],
          ourScore: '',
          oppScore: '',
          ourTb: '',
          oppTb: '',
          showTb: false,
          poolName: 'Group A'
        }
      ]
    };
    const rebuiltSingles = buildPracticePoolCourts(staleEmptyDoublesTeam, {
      defaultFormat: 'Singles',
      targetGroupCount: 4,
      maxCourts: 4,
      ignoreExistingCourtFormats: true
    });
    expect(rebuiltSingles.courts.length).toBeGreaterThan(0);
    expect(rebuiltSingles.courts.every((c) => c.type === 'Singles')).toBe(true);
  });

  it('keeps RSVP links, poll signatures, preselection, and response sync working for players added after poll creation', () => {
    const pollId = 'poll_added_after_123456';
    const initialTeam = makeTeam({
      id: 'team_rsvp_late',
      rsvpPollId: pollId,
      players: [
        makePlayer('p1', 'Alex Morgan', 'pending'),
        makePlayer('p2', 'Blake Chen', 'pending')
      ]
    });

    const initialPollPlayers = buildRsvpPollPlayers(initialTeam);
    const pollSnapshot = {
      id: pollId,
      ownerUid: 'coach-uid',
      teamId: initialTeam.id,
      teamName: initialTeam.name,
      date: initialTeam.matchInfo.date,
      opponent: initialTeam.matchInfo.opponent,
      location: initialTeam.matchInfo.location,
      homeAway: initialTeam.matchInfo.homeAway,
      checkInTime: initialTeam.matchInfo.checkInTime,
      doublesTime: initialTeam.matchInfo.doublesTime,
      singlesTime: initialTeam.matchInfo.singlesTime,
      isOpen: true,
      players: initialPollPlayers.players,
      playerIds: initialPollPlayers.playerIds,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000
    };

    // Baseline signatures between the live team and Firestore poll document match identically
    expect(computeRsvpPollMetaSignatureFromTeam(pollId, initialTeam)).toBe(
      computeRsvpPollMetaSignatureFromPoll(pollSnapshot)
    );
    const basePlayersSig = computeRsvpPollPlayersSignature(pollSnapshot.players);

    // Editing a match text field changes the meta signature, but NOT the players signature
    const editedLocationTeam: Team = {
      ...initialTeam,
      matchInfo: { ...initialTeam.matchInfo, location: 'Riverside Courts' }
    };
    expect(computeRsvpPollMetaSignatureFromTeam(pollId, editedLocationTeam)).not.toBe(
      computeRsvpPollMetaSignatureFromPoll(pollSnapshot)
    );
    expect(
      computeRsvpPollPlayersSignature(buildRsvpPollPlayers(editedLocationTeam).players)
    ).toBe(basePlayersSig);

    // Adding a new player AFTER poll creation (even with an unsanitized/legacy ID) changes both signatures
    const addedPlayer = makePlayer('legacy/player 3!', 'Casey LateAdd', 'pending');
    const teamAfterAdd: Team = {
      ...initialTeam,
      players: [...initialTeam.players, addedPlayer]
    };
    const updatedPollPlayers = buildRsvpPollPlayers(teamAfterAdd);
    const sanitizedAddedId = updatedPollPlayers.players.find((p) => p.name === 'Casey LateAdd')!.id;
    expect(updatedPollPlayers.playerIds).toContain(sanitizedAddedId);
    expect(computeRsvpPollPlayersSignature(updatedPollPlayers.players)).not.toBe(basePlayersSig);
    expect(computeRsvpPollMetaSignatureFromTeam(pollId, teamAfterAdd)).not.toBe(
      computeRsvpPollMetaSignatureFromPoll(pollSnapshot)
    );

    // Personalized single & sibling links sanitize player IDs so they match poll.playerIds
    const singleUrl = buildRsvpUrl(pollId, addedPlayer.id, 'https://example.com');
    const singleParams = new URL(singleUrl).searchParams;
    expect(singleParams.get('r')).toBe(pollId);
    expect(singleParams.get('p')).toBe(sanitizedAddedId);

    const familyUrl = buildRsvpUrl(pollId, ['p1', addedPlayer.id], 'https://example.com');
    const familyParams = new URL(familyUrl).searchParams;
    expect(familyParams.get('p')).toBe(`p1,${sanitizedAddedId}`);

    // ParentRsvpPage resolves both sanitized and raw/unsanitized IDs cleanly without duplicates
    expect(
      resolveMatchingPollPlayerIds(
        parsePreselectedPlayerIds(`p1,${addedPlayer.id},${sanitizedAddedId}`),
        updatedPollPlayers.players
      )
    ).toEqual(['p1', sanitizedAddedId]);

    // Incoming responses (and subsequent changes) for the late-added player reconcile cleanly
    const firstResp = {
      playerId: sanitizedAddedId,
      status: 'in' as const,
      availabilityWindow: '1st Hr' as const,
      note: 'Can only play first hour',
      updatedAtMs: 1_700_000_100_000,
      serverUpdatedAtMs: 1_700_000_100_000
    };
    const afterFirst = reconcileRsvpResponsesIntoTeam(teamAfterAdd, [firstResp]);
    expect(afterFirst.changed).toBe(true);
    const casey1 = afterFirst.team.players.find((p) => p.id === addedPlayer.id)!;
    expect(casey1.status).toBe('in');
    expect(casey1.availabilityWindow).toBe('1st Hr');
    expect(casey1.rsvpNote).toBe('Can only play first hour');
    expect(casey1.rsvpResponseTs).toBe(1_700_000_100_000);

    const changedResp = {
      ...firstResp,
      status: 'out' as const,
      availabilityWindow: 'full' as const,
      note: 'Schedule changed',
      updatedAtMs: 1_700_000_200_000,
      serverUpdatedAtMs: 1_700_000_200_000
    };
    const afterChange = reconcileRsvpResponsesIntoTeam(afterFirst.team, [changedResp]);
    expect(afterChange.changed).toBe(true);
    const casey2 = afterChange.team.players.find((p) => p.id === addedPlayer.id)!;
    expect(casey2.status).toBe('out');
    expect(casey2.available).toBe(false);
    expect(casey2.rsvpNote).toBe('Schedule changed');
    expect(casey2.rsvpResponseTs).toBe(1_700_000_200_000);

    // Bare or unknown player preselect resolves to empty so private 1-to-1 guard never exposes roster
    expect(resolveMatchingPollPlayerIds(parsePreselectedPlayerIds(''), updatedPollPlayers.players)).toEqual([]);
    expect(
      resolveMatchingPollPlayerIds(parsePreselectedPlayerIds('nonexistent_player'), updatedPollPlayers.players)
    ).toEqual([]);

    // Template preview placeholder attaches cleanly without leaking a bare shared link
    const previewMsg = attachRsvpLinkToMessage(
      applyTemplateTags('Hi [First Name], please RSVP here:', initialTeam, '[Personal RSVP Link]'),
      'Hi [First Name], please RSVP here:',
      '[Personal RSVP Link]'
    );
    expect(previewMsg).toContain('[Personal RSVP Link]');
    expect(previewMsg).not.toContain('?r=');
  });

  it('leaves Matchplay message blank except for the header until lineup information is complete', () => {
    const players = ['p1', 'p2', 'p3', 'p4'].map((id, i) => ({
      ...makePlayer(id, `Player ${i + 1}`, 'in'),
      practicePool: 'Group A'
    }));
    const unbuiltTeam: Team = {
      ...makePracticeTeam(players),
      matchInfo: {
        ...makePracticeTeam(players).matchInfo,
        opponent: 'Sunday Matchplay',
        date: 'Sun, Dec 20',
        location: 'KCRC Merriam'
      },
      courts: [
        {
          id: 'empty-1',
          type: 'Doubles',
          label: 'Doubles #1',
          timeSlot: '1st Hr',
          slots: ['', '', '', ''],
          oppNames: ['', ''],
          ourScore: '',
          oppScore: '',
          ourTb: '',
          oppTb: '',
          showTb: false
        }
      ]
    };

    expect(isMatchplayLineupComplete(unbuiltTeam)).toBe(false);
    const unbuiltDefault = formatPracticeMatchplayMessage(unbuiltTeam, 'pool');
    expect(unbuiltDefault).toBe(
      ['Sunday Matchplay · Sun, Dec 20', 'Location: KCRC Merriam', 'Time: 3:00 - 5:00 PM', 'Warmup: 3:00 PM'].join('\n')
    );

    // Custom template with footer text also stays header-only until lineup is complete
    const customTpl = [
      '[Title]',
      'Location: [Location]',
      'Time: [Time]',
      'Warmup: [Warmup]',
      '',
      '[Groups]',
      '',
      'Bring water!'
    ].join('\n');
    expect(formatPracticeMatchplayMessage(unbuiltTeam, 'pool', customTpl)).toBe(
      ['Sunday Matchplay · Sun, Dec 20', 'Location: KCRC Merriam', 'Time: 3:00 - 5:00 PM', 'Warmup: 3:00 PM'].join('\n')
    );

    // Partially filled lineup (1 open slot) still stays header-only
    const built = buildPracticePoolCourts(unbuiltTeam);
    const partialCourts = built.courts.map((c, idx) =>
      idx === 0 ? { ...c, slots: [c.slots[0], c.slots[1], c.slots[2], ''] } : c
    );
    const partialTeam: Team = { ...unbuiltTeam, players: built.players, courts: partialCourts };
    expect(isMatchplayLineupComplete(partialTeam)).toBe(false);
    expect(formatPracticeMatchplayMessage(partialTeam, 'pool')).toBe(
      ['Sunday Matchplay · Sun, Dec 20', 'Location: KCRC Merriam', 'Time: 3:00 - 5:00 PM', 'Warmup: 3:00 PM'].join('\n')
    );

    // Once all court slots are complete, full lineup renders normally
    const completeTeam: Team = { ...unbuiltTeam, players: built.players, courts: built.courts };
    expect(isMatchplayLineupComplete(completeTeam)).toBe(true);
    const completeMsg = formatPracticeMatchplayMessage(completeTeam, 'pool', customTpl);
    expect(completeMsg).toContain('GROUP A — Court 1');
    expect(completeMsg).toContain('Round 1');
    expect(completeMsg).toContain('Bring water!');
  });
});



