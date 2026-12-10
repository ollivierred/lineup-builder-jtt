import { describe, expect, it } from 'bun:test';
import type { Court, MatchInfo, Player, Team } from '../src/types';
import {
  applyTemplateTags,
  attachRsvpLinkToMessage,
  buildAutoFilledCourts,
  buildCoachTextMessage,
  buildPersonalizedCheckInMessage,
  computePlayerStats,
  computeScorecardTotals,
  computeSeasonRecord,
  formatPhoneInput,
  formatSiblingNames,
  getAvailabilityCounts,
  getTeamCoverageMetrics,
  groupPlayersByHousehold
} from '../src/utils/teamHelpers';
import { parsePreselectedPlayerIds } from '../src/components/ParentRsvpPage';
import { normalizeState } from '../src/utils/storage';
import { sanitizeStateForCloud } from '../src/utils/cloudSync';
import {
  buildAppRootUrl,
  buildCoachInviteUrl,
  buildRsvpPollPlayers,
  buildRsvpUrl,
  extractCoachInviteIdFromUrl,
  generateRsvpPollToken,
  isValidRsvpPollToken
} from '../src/utils/rsvpSync';
import { applyScheduledMatchToInfo, parseScheduleLines } from '../src/utils/scheduleHelpers';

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
});
