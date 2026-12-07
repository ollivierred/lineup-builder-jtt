import { describe, expect, it } from 'bun:test';
import type { Court, MatchInfo, Player, Team } from '../src/types';
import {
  applyTemplateTags,
  buildAutoFilledCourts,
  buildCoachTextMessage,
  computePlayerStats,
  computeScorecardTotals,
  computeSeasonRecord,
  formatPhoneInput,
  getAvailabilityCounts,
  getTeamCoverageMetrics
} from '../src/utils/teamHelpers';
import { normalizeState } from '../src/utils/storage';
import { sanitizeStateForCloud } from '../src/utils/cloudSync';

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
});
