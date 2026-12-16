import { describe, expect, test } from 'bun:test';
import { DEFAULT_MATCHPLAY_PRESET } from '../src/constants';
import type { AppState, Player, Team } from '../src/types';
import {
  assignSuggestedPracticePools,
  buildPracticePoolCourts,
  describePracticePoolPlan,
  hasAssignedMatchplayPlayers,
  splitCountIntoExactGroups,
  suggestPracticeGroupPlan
} from '../src/utils/practicePools';
import { createDefaultCourts, normalizeState } from '../src/utils/storage';
import { sanitizeStateForCloud } from '../src/utils/cloudSync';

const makePlayers = (count: number, squadTags?: string[]): Player[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `p_${i + 1}`,
    name: `Player ${i + 1}`,
    gender: i % 2 === 0 ? 'M' : 'F',
    status: 'in',
    available: true,
    ...(squadTags ? { squadTag: squadTags[i % squadTags.length] } : {})
  }));

const makePracticeTeam = (players: Player[], roundCount: 1 | 2 | 3 = 3): Team => ({
  id: 'club_practice',
  name: 'Club Matchplay',
  mode: 'practice',
  matchInfo: {
    date: 'Sun, Dec 20',
    opponent: 'Club Practice',
    location: 'KCRC Merriam',
    homeAway: 'Home',
    checkInTime: '3:00 - 3:25 PM',
    doublesTime: '3:25 PM',
    singlesTime: '3:55 PM',
    startTime: '3:00 PM',
    endTime: '5:00 PM',
    roundCount,
    locked: false,
    lineupLocked: false
  },
  players,
  courts: createDefaultCourts(true),
  history: []
});

describe('Matchplay group count suggestion engine', () => {
  test('returns empty plan when fewer than 2 players are checked in', () => {
    expect(suggestPracticeGroupPlan(0).suggestedGroups).toBe(0);
    expect(suggestPracticeGroupPlan(0).effectiveGroups).toBe(0);
    expect(suggestPracticeGroupPlan(1).suggestedGroups).toBe(0);
    expect(suggestPracticeGroupPlan(1).groupSizes).toEqual([]);
  });

  test('suggests clean 4–5 player doubles groups across common attendance sizes', () => {
    expect(suggestPracticeGroupPlan(4)).toMatchObject({
      suggestedGroups: 1,
      effectiveGroups: 1,
      groupSizes: [4],
      courtsNeeded: 1
    });

    expect(suggestPracticeGroupPlan(5)).toMatchObject({
      suggestedGroups: 1,
      effectiveGroups: 1,
      groupSizes: [5],
      courtsNeeded: 1
    });

    expect(suggestPracticeGroupPlan(8)).toMatchObject({
      suggestedGroups: 2,
      effectiveGroups: 2,
      groupSizes: [4, 4],
      courtsNeeded: 2
    });

    expect(suggestPracticeGroupPlan(12)).toMatchObject({
      suggestedGroups: 3,
      effectiveGroups: 3,
      groupSizes: [4, 4, 4],
      courtsNeeded: 3
    });

    expect(suggestPracticeGroupPlan(16)).toMatchObject({
      suggestedGroups: 4,
      effectiveGroups: 4,
      groupSizes: [4, 4, 4, 4],
      courtsNeeded: 4
    });
  });

  test('respects maxCourts cap and reports court-limited plan cleanly', () => {
    const plan = suggestPracticeGroupPlan(16, { maxCourts: 2, defaultFormat: 'Doubles' });
    expect(plan.suggestedGroups).toBe(2);
    expect(plan.effectiveGroups).toBe(2);
    expect(plan.cappedByCourts).toBe(true);
    expect(plan.groupSizes).toEqual([8, 8]);
  });

  test('honors manual targetGroupCount override within bounds', () => {
    const plan = suggestPracticeGroupPlan(12, { targetGroupCount: 2, defaultFormat: 'Doubles' });
    expect(plan.suggestedGroups).toBe(3);
    expect(plan.effectiveGroups).toBe(2);
    expect(plan.maxPlayableGroups).toBe(6);
    expect(plan.groupSizes).toEqual([6, 6]);
    expect(plan.courtsNeeded).toBe(4); // each 6-player group runs 1 Doubles + 1 Singles
  });

  test('adapts suggested groups and court estimates for Singles defaultFormat', () => {
    const plan = suggestPracticeGroupPlan(8, { defaultFormat: 'Singles' });
    expect(plan.suggestedGroups).toBe(2);
    expect(plan.groupSizes).toEqual([4, 4]);
    expect(plan.courtsNeeded).toBe(4); // 2 singles courts per 4-player group
    expect(describePracticePoolPlan(4, 'Singles', 3)).toBe('2 Singles courts · 3 rounds · 0 sit-outs');
    expect(describePracticePoolPlan(5, 'Doubles', 3)).toBe('1 Doubles court · 3 rounds · 1 rotating bye');
  });

  test('splitCountIntoExactGroups evenly divides counts across requested groups', () => {
    expect(splitCountIntoExactGroups(10, 3)).toEqual([4, 3, 3]);
    expect(splitCountIntoExactGroups(9, 2)).toEqual([5, 4]);
    expect(splitCountIntoExactGroups(4, 1)).toEqual([4]);
  });
});

describe('Matchplay pool assignment and court building with group settings', () => {
  test('assignSuggestedPracticePools honors explicit targetGroupCount in by-squad and mix-all modes', () => {
    const players = makePlayers(12, ['14U', '18U']);
    const assignedBySquad = assignSuggestedPracticePools(players, 'by-squad', {
      targetGroupCount: 2,
      deterministic: true
    });
    const groupsBySquad = new Set(assignedBySquad.map((p) => p.practicePool));
    expect(groupsBySquad).toEqual(new Set(['Group A', 'Group B']));
    expect(assignedBySquad.filter((p) => p.practicePool === 'Group A')).toHaveLength(6);
    expect(assignedBySquad.filter((p) => p.practicePool === 'Group B')).toHaveLength(6);

    const assignedMix = assignSuggestedPracticePools(players, 'mix-all', {
      targetGroupCount: 4,
      deterministic: true
    });
    const groupsMix = new Set(assignedMix.map((p) => p.practicePool));
    expect(groupsMix.size).toBe(4);
  });

  test('buildPracticePoolCourts applies defaultFormat Singles and targetGroupCount', () => {
    const team = makePracticeTeam(makePlayers(8), 2);
    const built = buildPracticePoolCourts(team, {
      defaultFormat: 'Singles',
      targetGroupCount: 2,
      deterministic: true
    });

    expect(built.poolNames).toEqual(['Group A', 'Group B']);
    // 2 groups x 2 singles courts x 2 rounds = 8 courts
    expect(built.courts.length).toBe(8);
    expect(built.courts.every((c) => c.type === 'Singles')).toBe(true);
    expect(built.courts.every((c) => c.slots.every(Boolean))).toBe(true);
  });

  test('hasAssignedMatchplayPlayers detects empty default courts vs built/assigned lineups', () => {
    const emptyTeam = makePracticeTeam(makePlayers(8));
    expect(hasAssignedMatchplayPlayers(emptyTeam)).toBe(false);

    const built = buildPracticePoolCourts(emptyTeam, { deterministic: true });
    const populatedTeam: Team = { ...emptyTeam, players: built.players, courts: built.courts };
    expect(hasAssignedMatchplayPlayers(populatedTeam)).toBe(true);

    const defaultedTeam: Team = {
      ...emptyTeam,
      courts: emptyTeam.courts.map((c, idx) => (idx === 0 ? { ...c, isDefaulted: true } : c))
    };
    expect(hasAssignedMatchplayPlayers(defaultedTeam)).toBe(true);
  });
});

describe('MatchplayPreset normalization and cloud sanitization', () => {
  test('normalizeState preserves valid Matchplay group settings and resets out-of-range values safely', () => {
    const rawValid = {
      activeTeamId: 'club_practice',
      teams: [makePracticeTeam(makePlayers(4))],
      matchplayPreset: {
        ...DEFAULT_MATCHPLAY_PRESET,
        defaultFormat: 'Singles',
        preferredGroupSize: 6,
        maxCourts: 4
      }
    } as unknown as AppState;

    const normalizedValid = normalizeState(rawValid);
    expect(normalizedValid.matchplayPreset?.defaultFormat).toBe('Singles');
    expect(normalizedValid.matchplayPreset?.preferredGroupSize).toBe(6);
    expect(normalizedValid.matchplayPreset?.maxCourts).toBe(4);

    const rawOutOfRange = {
      activeTeamId: 'club_practice',
      teams: [makePracticeTeam(makePlayers(4))],
      matchplayPreset: {
        ...DEFAULT_MATCHPLAY_PRESET,
        preferredGroupSize: 12,
        maxCourts: 99
      }
    } as unknown as AppState;

    const normalizedFallback = normalizeState(rawOutOfRange);
    expect(normalizedFallback.matchplayPreset?.preferredGroupSize).toBe(4);
    expect(normalizedFallback.matchplayPreset?.maxCourts).toBe(0);
  });

  test('sanitizeStateForCloud retains valid optional Matchplay group settings', () => {
    const state = normalizeState({
      activeTeamId: 'club_practice',
      teams: [makePracticeTeam(makePlayers(4))],
      matchplayPreset: {
        ...DEFAULT_MATCHPLAY_PRESET,
        defaultFormat: 'Singles',
        preferredGroupSize: 5,
        maxCourts: 3
      }
    });

    const sanitized = sanitizeStateForCloud(state);
    expect(sanitized.matchplayPreset?.defaultFormat).toBe('Singles');
    expect(sanitized.matchplayPreset?.preferredGroupSize).toBe(5);
    expect(sanitized.matchplayPreset?.maxCourts).toBe(3);
  });
});
