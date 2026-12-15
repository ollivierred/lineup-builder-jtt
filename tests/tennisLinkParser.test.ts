import { describe, expect, it } from 'bun:test';
import type { Team } from '../src/types';
import {
  archivedSeasonToVirtualTeam,
  computePlayerStats,
  createEmptyArchivedSeason,
  recomputeArchivedSeason
} from '../src/utils/teamHelpers';
import {
  applyTennisLinkImport,
  applyTennisLinkImportToArchivedSeason,
  buildTennisLinkImportPreviews,
  matchPlayerNameToRoster,
  parseTennisLinkText
} from '../src/utils/tennisLinkParser';

function makeSampleTeam(): Team {
  return {
    id: 'team-1',
    name: 'Baseline Blazers',
    matchInfo: {
      date: 'Sun, Nov 15',
      opponent: 'River City',
      location: 'Home Courts',
      homeAway: 'Home',
      checkInTime: '3:45 PM',
      doublesTime: '4:00 PM',
      singlesTime: '5:00 PM'
    },
    players: [
      { id: 'p1', name: 'Alex Morgan', gender: 'F', status: 'in', available: true },
      { id: 'p2', name: 'Jordan Lee', gender: 'M', status: 'in', available: true },
      { id: 'p3', name: 'Taylor Brooks', gender: 'F', status: 'in', available: true },
      { id: 'p4', name: 'Casey Nguyen', gender: 'M', status: 'in', available: true },
      { id: 'p5', name: 'Riley Patel', gender: 'F', status: 'in', available: true },
      { id: 'p6', name: 'Jamie Carter', gender: 'M', status: 'in', available: true },
      { id: 'p7', name: 'Morgan Ellis', gender: 'F', status: 'in', available: true }
    ],
    courts: [],
    history: [
      {
        id: 'existing-nov1',
        date: 'Sun, Nov 1',
        opponent: 'Valley Aces',
        homeAway: 'Home',
        result: '',
        scoreSummary: '',
        entries: [{ playerId: 'p1', format: 'Singles', court: '#1 Singles' }],
        availablePlayerIds: ['p1', 'p7']
      }
    ]
  };
}

const SAMPLE_HOME_SCORECARD = `
Match #900101 in 2026 Fall Junior Team Tennis
Metro Baseline Blazers [Team ID:111111] Vs. Valley Aces [Team ID:222222]
Date Scheduled: 11/1/2026 4:00 PM  Date Match Played : 11/1/2026
Match Win Criteria : Games won
Winner\tMetro Baseline Blazers*\tAssign Sports Award\tValley Aces\tAssign Sports Award\tWinning Team Score\tResult
# 1 Singles - Scoring Format: Pro-Set (8 Games)
Valley Aces is the Winner\tAlex Morgan\t\tQuinn Harper\t\t8 - 7\tCompleted
# 2 Singles - Scoring Format: Pro-Set (8 Games)
Valley Aces is the Winner\tJordan Lee\t\tAvery Stone\t\t8 - 5\tCompleted
# 1 Doubles - Scoring Format: Pro-Set (8 Games)
Metro Baseline Blazers is the Winner\tTaylor Brooks\t\tParker Reed\t\t8 - 4\tCompleted
\tCasey Nguyen\t\tDrew Shaw
# 2 Doubles - Scoring Format: Pro-Set (8 Games)
Valley Aces is the Winner\tRiley Patel\t\tSkylar Cole\t\t8 - 7\tCompleted
\tJamie Carter\t\tReese Ward
Total Team Score:
Metro Baseline Blazers  Valley Aces
Matches  1  3
Sets     1  3
Games    27 28
`;

const SAMPLE_AWAY_SCORECARD = `
Match #900102 in 2026 Fall Junior Team Tennis
Valley Aces [Team ID:222222] Vs. Metro Baseline Blazers [Team ID:111111]
Date Scheduled: 11/22/2026 4:00 PM  Date Match Played : 11/22/2026
Match Win Criteria : Games won
Winner\tValley Aces*\tAssign Sports Award\tMetro Baseline Blazers\tAssign Sports Award\tWinning Team Score\tResult
# 1 Singles - Scoring Format: Pro-Set (8 Games)
Metro Baseline Blazers is the Winner\tQuinn Harper\t\tAlex Morgan\t\t8 - 3\tCompleted
# 1 Doubles - Scoring Format: Pro-Set (8 Games)
Metro Baseline Blazers is the Winner\tParker Reed\t\tTaylor Brooks\t\t8 - 5\tCompleted
\tDrew Shaw\t\tCasey Nguyen
Total Team Score:
Valley Aces  Metro Baseline Blazers
Matches  0  2
Sets     0  2
Games    8  16
`;

describe('tennisLinkParser', () => {
  it('flips Winning Team Score correctly when opponent wins a court', () => {
    const team = makeSampleTeam();
    const parsed = parseTennisLinkText(
      SAMPLE_HOME_SCORECARD,
      team.name,
      team.players.map((p) => p.name)
    );

    expect(parsed).toHaveLength(1);
    const m = parsed[0];
    expect(m.date).toBe('2026-11-01');
    expect(m.ourTeamSide).toBe('home');
    expect(m.opponent).toBe('Valley Aces');
    expect(m.ourTotalGames).toBe('27');
    expect(m.oppTotalGames).toBe('28');
    expect(m.courts).toHaveLength(4);

    // #1 Singles lost 7-8
    expect(m.courts[0].courtLabel).toBe('#1 Singles');
    expect(m.courts[0].ourPlayers).toEqual(['Alex Morgan']);
    expect(m.courts[0].ourScore).toBe('7');
    expect(m.courts[0].oppScore).toBe('8');

    // #1 Doubles won 8-4
    expect(m.courts[2].courtLabel).toBe('#1 Doubles');
    expect(m.courts[2].ourPlayers).toEqual(['Taylor Brooks', 'Casey Nguyen']);
    expect(m.courts[2].ourScore).toBe('8');
    expect(m.courts[2].oppScore).toBe('4');
  });

  it('detects Away side and keeps winning score in our favor when our team wins', () => {
    const team = makeSampleTeam();
    const parsed = parseTennisLinkText(
      SAMPLE_AWAY_SCORECARD,
      team.name,
      team.players.map((p) => p.name)
    );

    expect(parsed).toHaveLength(1);
    const m = parsed[0];
    expect(m.ourTeamSide).toBe('away');
    expect(m.opponent).toBe('Valley Aces');
    expect(m.ourTotalGames).toBe('16');
    expect(m.oppTotalGames).toBe('8');
    expect(m.courts[0].ourPlayers).toEqual(['Alex Morgan']);
    expect(m.courts[0].ourScore).toBe('8');
    expect(m.courts[0].oppScore).toBe('3');
  });

  it('fuzzy matches roster players by full name, initial, unique first name, or small typo', () => {
    const team = makeSampleTeam();
    expect(matchPlayerNameToRoster('Alex Morgan', team.players)?.id).toBe('p1');
    expect(matchPlayerNameToRoster('Alex M.', team.players)?.id).toBe('p1');
    expect(matchPlayerNameToRoster('Taylor', team.players)?.id).toBe('p3');
    expect(matchPlayerNameToRoster('Casey Ngyuen', team.players)?.id).toBe('p4');
    expect(matchPlayerNameToRoster('Unknown Player', team.players)).toBeNull();
  });

  it('updates existing match without losing availablePlayerIds and adds new match in date order', () => {
    const team = makeSampleTeam();
    const parsed = parseTennisLinkText(
      `${SAMPLE_HOME_SCORECARD}\n${SAMPLE_AWAY_SCORECARD}`,
      team.name,
      team.players.map((p) => p.name)
    );
    const previews = buildTennisLinkImportPreviews(parsed, team);

    expect(previews).toHaveLength(2);
    // Newest first (Nov 22 add, Nov 1 update)
    expect(previews[0].mode).toBe('add');
    expect(previews[0].homeAway).toBe('Away');
    expect(previews[0].result).toBe('W');
    expect(previews[0].scoreSummary).toBe('16-8');

    expect(previews[1].mode).toBe('update');
    expect(previews[1].existingMatchId).toBe('existing-nov1');
    expect(previews[1].result).toBe('L');
    expect(previews[1].scoreSummary).toBe('27-28');

    const { team: updatedTeam, updatedCount, addedCount } = applyTennisLinkImport(team, previews);
    expect(updatedCount).toBe(1);
    expect(addedCount).toBe(1);
    expect(updatedTeam.history).toHaveLength(2);

    // Chronological order: Nov 22 first, Nov 1 second
    expect(updatedTeam.history[0].scoreSummary).toBe('16-8');
    const nov1 = updatedTeam.history[1];
    expect(nov1.id).toBe('existing-nov1');
    expect(nov1.scoreSummary).toBe('27-28');
    expect(nov1.result).toBe('L');
    // Preserves sat-out player p7!
    expect(nov1.availablePlayerIds).toContain('p7');

    // Verify Total Games Won stat accumulates across both matches
    const stats = computePlayerStats(updatedTeam);
    // Alex Morgan won 7 games on Nov 1 + 8 games on Nov 22 = 15 games won
    expect(stats.p1.gamesWon).toBe(15);
    // Taylor Brooks won 8 + 8 = 16 games won
    expect(stats.p3.gamesWon).toBe(16);
    // Morgan Ellis did not play in either of the 2 logged matches
    expect(stats.p7.timesOut).toBe(2);
  });

  it('imports TennisLink scorecards into a brand-new archived team and aggregates player stats across matches', () => {
    const emptyArchive = createEmptyArchivedSeason('12U Aces', 'Winter 2026', '2026-12-14T20:00:00.000Z');
    expect(emptyArchive.teamName).toBe('12U Aces');
    expect(emptyArchive.label).toBe('Winter 2026');
    expect(emptyArchive.record).toEqual({ wins: 0, losses: 0, ties: 0, total: 0 });

    const virtualTeam = archivedSeasonToVirtualTeam(emptyArchive);
    const previews = buildTennisLinkImportPreviews(
      [
        {
          date: '11/08/2026',
          homeTeam: '12U Aces',
          awayTeam: 'North Stars',
          ourTeamSide: 'home',
          opponent: 'North Stars',
          ourTotalGames: '20',
          oppTotalGames: '12',
          courts: [
            {
              format: 'Doubles',
              courtLabel: 'Doubles 1',
              ourPlayers: ['Maya Lin', 'Devon Park'],
              ourScore: '8',
              oppScore: '4'
            },
            {
              format: 'Singles',
              courtLabel: 'Singles 1',
              ourPlayers: ['Maya Lin'],
              ourScore: '6',
              oppScore: '4'
            },
            {
              format: 'Singles',
              courtLabel: 'Singles 2',
              ourPlayers: ['Riley Chen'],
              ourScore: '6',
              oppScore: '4'
            }
          ]
        },
        {
          date: '11/15/2026',
          homeTeam: 'Metro Racquets',
          awayTeam: '12U Aces',
          ourTeamSide: 'away',
          opponent: 'Metro Racquets',
          ourTotalGames: '10',
          oppTotalGames: '16',
          courts: [
            {
              format: 'Doubles',
              courtLabel: 'Doubles 1',
              ourPlayers: ['Maya Lin', 'Devon Park'],
              ourScore: '5',
              oppScore: '8'
            },
            {
              format: 'Singles',
              courtLabel: 'Singles 1',
              ourPlayers: ['Devon Park'],
              ourScore: '5',
              oppScore: '8'
            }
          ]
        }
      ],
      virtualTeam
    );

    const { season: imported, addedCount, updatedCount } = applyTennisLinkImportToArchivedSeason(
      emptyArchive,
      previews
    );

    expect(addedCount).toBe(2);
    expect(updatedCount).toBe(0);
    expect(imported.record).toEqual({ wins: 1, losses: 1, ties: 0, total: 2 });
    expect(imported.matches).toHaveLength(2);
    expect(imported.playerSummaries).toHaveLength(3);

    const maya = imported.playerSummaries.find((p) => p.name === 'Maya Lin');
    const devon = imported.playerSummaries.find((p) => p.name === 'Devon Park');
    const riley = imported.playerSummaries.find((p) => p.name === 'Riley Chen');

    expect(maya).toBeDefined();
    expect(maya?.doubles).toBe(2);
    expect(maya?.singles).toBe(1);
    expect(maya?.totalPlayed).toBe(3);
    expect(maya?.gamesWon).toBe(19);
    expect(maya?.timesOut).toBe(0);

    expect(devon?.doubles).toBe(2);
    expect(devon?.singles).toBe(1);
    expect(devon?.gamesWon).toBe(18);

    expect(riley?.singles).toBe(1);
    expect(riley?.gamesWon).toBe(6);
    expect(riley?.timesOut).toBe(1);

    // Editing a match result recomputes the archived season record cleanly
    const edited = recomputeArchivedSeason({
      ...imported,
      teamName: '12U Aces Gold',
      matches: imported.matches.map((m, idx) =>
        idx === 0 ? { ...m, result: 'W', scoreSummary: '18-14' } : m
      )
    });
    expect(edited.teamName).toBe('12U Aces Gold');
    expect(edited.record).toEqual({ wins: 2, losses: 0, ties: 0, total: 2 });
  });
});
