import { describe, expect, it } from 'bun:test';
import {
  parseScoreTotals,
  parseTennisLinkOcrData,
  teamSimilarityScore,
  toIsoDate,
  type OcrRawBlock,
  type OcrRawLine,
  type OcrRawWord
} from '../server/tennisLinkOcr';

interface PositionedText {
  x: number;
  text: string;
}

function makeLine(y: number, segments: PositionedText[], lineHeight = 18): OcrRawLine {
  const words: OcrRawWord[] = [];
  for (const seg of segments) {
    let cursorX = seg.x;
    for (const token of seg.text.trim().split(/\s+/).filter(Boolean)) {
      const width = Math.max(14, token.length * 8);
      words.push({
        text: token,
        bbox: {
          x0: cursorX,
          y0: y,
          x1: cursorX + width,
          y1: y + lineHeight
        }
      });
      cursorX += width + 6;
    }
  }
  const x0 = words.length > 0 ? Math.min(...words.map((w) => w.bbox.x0)) : 0;
  const x1 = words.length > 0 ? Math.max(...words.map((w) => w.bbox.x1)) : 1000;
  return {
    text: words.map((w) => w.text).join(' '),
    bbox: { x0, y0: y, x1, y1: y + lineHeight },
    words
  };
}

function wrapLines(lines: OcrRawLine[]): { blocks: OcrRawBlock[]; fullText: string } {
  return {
    blocks: [{ paragraphs: [{ lines }] }],
    fullText: lines.map((l) => l.text || '').join('\n')
  };
}

// Column coordinates matching a 1000px-wide TennisLink scorecard screenshot
const COL = {
  winner: 16,
  home: 185,
  assign1: 390,
  away: 475,
  assign2: 690,
  score: 775,
  result: 905
};

describe('tennisLinkOcr pure parsing core', () => {
  it('parses dates, score totals, and team similarity accurately', () => {
    expect(toIsoDate('11/5/2026')).toBe('2026-11-05');
    expect(toIsoDate('3/9/26')).toBe('2026-03-09');
    expect(toIsoDate('13/40/2026')).toBe('');

    expect(parseScoreTotals('8 - 6')).toEqual({
      winGames: 8,
      loseGames: 6,
      cleanText: '8-6'
    });
    expect(parseScoreTotals('6-4, 4-6, 1-0')).toEqual({
      winGames: 11,
      loseGames: 10,
      cleanText: '6-4, 4-6, 1-0'
    });
    expect(parseScoreTotals('Default')).toBeNull();

    expect(teamSimilarityScore('Genesis Baseline Blazers', 'Baseline Blazers')).toBeGreaterThan(
      teamSimilarityScore('Genesis Baseline Blazers', 'Valley Aces')
    );
  });

  it('extracts home match courts, flips Winning Team Score when opponent wins, and reads Total Team Score', () => {
    const lines: OcrRawLine[] = [
      makeLine(20, [
        { x: 16, text: 'Metro Baseline Blazers [Team ID:111111] Vs. Valley Aces [Team ID:222222]' }
      ]),
      makeLine(48, [
        { x: 16, text: 'Date Scheduled: 11/1/2026 4:00 PM  Date Match Played: 11/2/2026' }
      ]),
      makeLine(74, [{ x: 16, text: 'Match Win Criteria: Games won' }]),
      makeLine(104, [
        { x: COL.winner, text: 'Winner' },
        { x: COL.home, text: 'Metro Baseline Blazers*' },
        { x: COL.assign1, text: 'Assign' },
        { x: COL.away, text: 'Valley Aces' },
        { x: COL.assign2, text: 'Assign' },
        { x: COL.score, text: 'Winning Team Score' },
        { x: COL.result, text: 'Result' }
      ]),
      makeLine(134, [{ x: 16, text: '# 1 Singles - Scoring Format: Pro-Set (8 Games)' }]),
      makeLine(164, [
        { x: COL.winner, text: 'Valley Aces' },
        { x: COL.home, text: 'Alex Rivera' },
        { x: COL.away, text: 'Quinn Harper' },
        { x: COL.score, text: '8-5' },
        { x: COL.result, text: 'Completed' }
      ]),
      makeLine(184, [{ x: COL.winner, text: 'is the Winner' }]),
      makeLine(214, [{ x: 16, text: '# 1 Doubles - Scoring Format: Pro-Set (8 Games)' }]),
      makeLine(244, [
        { x: COL.winner, text: 'Baseline Blazers' },
        { x: COL.home, text: 'Jordan Kim' },
        { x: COL.away, text: 'Avery Stone' },
        { x: COL.score, text: '8-4' },
        { x: COL.result, text: 'Completed' }
      ]),
      makeLine(268, [
        { x: COL.winner, text: 'is the Winner' },
        { x: COL.home, text: 'Sam Patel' },
        { x: COL.away, text: 'Parker Reed' }
      ]),
      makeLine(316, [{ x: 16, text: 'Total Team Score:' }]),
      makeLine(342, [{ x: 16, text: 'Matches 1 1' }]),
      makeLine(366, [{ x: 16, text: 'Games 13 12' }])
    ];

    const { blocks, fullText } = wrapLines(lines);
    const parsed = parseTennisLinkOcrData(fullText, blocks, 'Baseline Blazers', [
      'Alex Rivera',
      'Jordan Kim',
      'Sam Patel'
    ]);

    expect(parsed.date).toBe('2026-11-02');
    expect(parsed.ourTeamSide).toBe('home');
    expect(parsed.opponent).toBe('Valley Aces');
    expect(parsed.ourTotalGames).toBe('13');
    expect(parsed.oppTotalGames).toBe('12');
    expect(parsed.courts).toHaveLength(2);

    // #1 Singles: Valley Aces won 8-5 -> ourScore=5, oppScore=8
    expect(parsed.courts[0].courtLabel).toBe('#1 Singles');
    expect(parsed.courts[0].ourPlayers).toEqual(['Alex Rivera']);
    expect(parsed.courts[0].courtWinnerSide).toBe('away');
    expect(parsed.courts[0].ourScore).toBe('5');
    expect(parsed.courts[0].oppScore).toBe('8');

    // #1 Doubles: Our team won 8-4 -> ourScore=8, oppScore=4
    expect(parsed.courts[1].courtLabel).toBe('#1 Doubles');
    expect(parsed.courts[1].ourPlayers).toEqual(['Jordan Kim', 'Sam Patel']);
    expect(parsed.courts[1].courtWinnerSide).toBe('home');
    expect(parsed.courts[1].ourScore).toBe('8');
    expect(parsed.courts[1].oppScore).toBe('4');
  });

  it('auto-infers court labels when dark-blue banners are skipped and falls back to roster matching for Away side', () => {
    // Deliberately garble both team names in the header so teamSimilarityScore ties at 0
    // and roster-name hits decide ourTeamSide === 'away'.
    const lines: OcrRawLine[] = [
      makeLine(20, [{ x: 16, text: 'Northside Eagles [Team ID:99] Vs. Westside Hawks [Team ID:88]' }]),
      makeLine(48, [{ x: 16, text: 'Date Scheduled: 11/15/2026 3:00 PM' }]),
      makeLine(74, [{ x: 16, text: 'Match Win Criteria: Games won' }]),
      makeLine(104, [
        { x: COL.winner, text: 'Winner' },
        { x: COL.home, text: 'Northside*' },
        { x: COL.assign1, text: 'Assign' },
        { x: COL.away, text: 'Westside' },
        { x: COL.assign2, text: 'Assign' },
        { x: COL.score, text: 'Winning' },
        { x: COL.result, text: 'Result' }
      ]),
      // No "#1 Singles" or "#1 Doubles" banners emitted by OCR
      makeLine(152, [
        { x: COL.winner, text: 'Westside Hawks' },
        { x: COL.home, text: 'Drew Shaw' },
        { x: COL.away, text: 'Alex Rivera' },
        { x: COL.score, text: '8-3' },
        { x: COL.result, text: 'Completed' }
      ]),
      makeLine(204, [
        { x: COL.winner, text: 'Northside Eagles' },
        { x: COL.home, text: 'Skylar Cole' },
        { x: COL.away, text: 'Jordan Kim' },
        { x: COL.score, text: '8-6' },
        { x: COL.result, text: 'Completed' }
      ]),
      makeLine(228, [
        { x: COL.home, text: 'Reese Ward' },
        { x: COL.away, text: 'Sam Patel' }
      ]),
      // Defaulted court with no numeric score
      makeLine(280, [
        { x: COL.winner, text: 'Westside Hawks' },
        { x: COL.home, text: 'Casey Bell' },
        { x: COL.away, text: 'Taylor Chen' },
        { x: COL.result, text: 'Default' }
      ])
    ];

    const { blocks, fullText } = wrapLines(lines);
    const parsed = parseTennisLinkOcrData(fullText, blocks, 'Unrelated Local Nickname', [
      'Alex Rivera',
      'Jordan Kim',
      'Sam Patel',
      'Taylor Chen'
    ]);

    expect(parsed.date).toBe('2026-11-15');
    expect(parsed.ourTeamSide).toBe('away');
    expect(parsed.opponent).toBe('Northside Eagles');
    expect(parsed.courts).toHaveLength(3);

    expect(parsed.courts[0].format).toBe('Singles');
    expect(parsed.courts[0].courtLabel).toBe('#1 Singles');
    expect(parsed.courts[0].ourPlayers).toEqual(['Alex Rivera']);
    expect(parsed.courts[0].ourScore).toBe('8');
    expect(parsed.courts[0].oppScore).toBe('3');

    expect(parsed.courts[1].format).toBe('Doubles');
    expect(parsed.courts[1].courtLabel).toBe('#1 Doubles');
    expect(parsed.courts[1].ourPlayers).toEqual(['Jordan Kim', 'Sam Patel']);
    expect(parsed.courts[1].ourScore).toBe('6');
    expect(parsed.courts[1].oppScore).toBe('8');

    expect(parsed.courts[2].format).toBe('Singles');
    expect(parsed.courts[2].courtLabel).toBe('#2 Singles');
    expect(parsed.courts[2].ourPlayers).toEqual(['Taylor Chen']);
    expect(parsed.courts[2].ourScore).toBe('');
    expect(parsed.courts[2].oppScore).toBe('');

    // No Total Team Score block -> sums completed courts (8+6=14 vs 3+8=11)
    expect(parsed.ourTotalGames).toBe('14');
    expect(parsed.oppTotalGames).toBe('11');
  });

  it('overrides a clipped Total Team Score Games row with the exact court sum and uses unmasked Team ID when roster is empty', () => {
    const lines: OcrRawLine[] = [
      makeLine(20, [
        { x: 16, text: 'Hilltop High [Team ID:******] Vs. River City Strikers [Team ID:4043530441]' }
      ]),
      makeLine(48, [
        { x: 16, text: 'Date Scheduled: 11/22/2026 4:00 PM  Date Match Played: 11/22/2026' }
      ]),
      makeLine(74, [{ x: 16, text: 'Match Win Criteria: Games won' }]),
      makeLine(104, [
        { x: COL.winner, text: 'Winner' },
        { x: COL.home, text: 'Hilltop High*' },
        { x: COL.assign1, text: 'Assign' },
        { x: COL.away, text: 'River City Strikers' },
        { x: COL.assign2, text: 'Assign' },
        { x: COL.score, text: 'Winning Team Score' },
        { x: COL.result, text: 'Result' }
      ]),
      makeLine(152, [
        { x: COL.winner, text: 'Hilltop High is the Winner' },
        { x: COL.home, text: 'Opp One' },
        { x: COL.away, text: 'Riley Brooks' },
        { x: COL.score, text: '8-5' },
        { x: COL.result, text: 'Completed' }
      ]),
      makeLine(204, [
        { x: COL.winner, text: 'River City Strikers is the Winner' },
        { x: COL.home, text: 'Opp Two' },
        { x: COL.away, text: 'Morgan Ellis' },
        { x: COL.score, text: '8-4' },
        { x: COL.result, text: 'Completed' }
      ]),
      makeLine(260, [{ x: 16, text: 'Total Team Score:' }]),
      // Simulate bottom-cropped OCR misread ("12" misread as "72")
      makeLine(288, [{ x: 16, text: 'Games 72 13' }])
    ];

    const { blocks, fullText } = wrapLines(lines);
    // Unrelated local team name AND empty roster -> unmasked numeric Team ID identifies Away side!
    const parsed = parseTennisLinkOcrData(fullText, blocks, '18U Fall Squad', []);

    expect(parsed.ourTeamSide).toBe('away');
    expect(parsed.opponent).toBe('Hilltop High');
    // Only our players extracted — opponent players never included
    expect(parsed.courts.flatMap((c) => c.ourPlayers)).toEqual(['Riley Brooks', 'Morgan Ellis']);
    // Court sum is 5+8=13 ours vs 8+4=12 opp, overriding garbled "72"
    expect(parsed.ourTotalGames).toBe('13');
    expect(parsed.oppTotalGames).toBe('12');

    // Compact / minor typo team name matching
    expect(teamSimilarityScore('River City Strikers', 'RiverCityStrikers')).toBeGreaterThan(0);
    expect(teamSimilarityScore('River City Strikers', 'Striekrs')).toBeGreaterThan(0);
  });
});

