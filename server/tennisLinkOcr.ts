import os from 'node:os';
import { createWorker } from 'tesseract.js';
import type { Worker } from 'tesseract.js';

export interface OcrParsedCourt {
  format: 'Doubles' | 'Singles' | 'Mixed';
  courtLabel: string;
  ourPlayers: string[];
  courtWinnerSide: 'home' | 'away' | 'unknown';
  winningTeamScore: string;
  ourScore: string;
  oppScore: string;
}

export interface OcrParsedMatch {
  date: string;
  homeTeam: string;
  awayTeam: string;
  ourTeamSide: 'home' | 'away';
  opponent: string;
  ourTotalGames: string;
  oppTotalGames: string;
  courts: OcrParsedCourt[];
}

export interface OcrBbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrRawWord {
  text?: string | null;
  bbox: OcrBbox;
}

export interface OcrRawLine {
  text?: string | null;
  bbox: OcrBbox;
  words?: OcrRawWord[] | null;
}

export interface OcrRawParagraph {
  lines?: OcrRawLine[] | null;
}

export interface OcrRawBlock {
  paragraphs?: OcrRawParagraph[] | null;
}

interface OcrWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
}

interface OcrLine {
  text: string;
  y0: number;
  y1: number;
  words: OcrWord[];
}

const STOPWORDS = new Set([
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
  'of',
  'is',
  'winner'
]);

let sharedWorkerPromise: Promise<Worker> | null = null;
let ocrQueue: Promise<unknown> = Promise.resolve();

function getOcrWorker(): Promise<Worker> {
  if (!sharedWorkerPromise) {
    sharedWorkerPromise = createWorker('eng', 1, {
      cachePath: os.tmpdir()
    }).catch((err) => {
      sharedWorkerPromise = null;
      throw err;
    });
  }
  return sharedWorkerPromise;
}

function runSerializedOcr<T>(fn: () => Promise<T>): Promise<T> {
  const next = ocrQueue.then(fn, fn);
  ocrQueue = next.catch(() => undefined);
  return next;
}

function normalizeAlpha(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function distinctiveTokens(name: string): string[] {
  const all = normalizeAlpha(name).split(' ').filter(Boolean);
  const filtered = all.filter((t) => !STOPWORDS.has(t) && t.length >= 2);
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

export function teamSimilarityScore(a: string, b: string): number {
  const normA = normalizeAlpha(a);
  const normB = normalizeAlpha(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 100;
  if (normA.includes(normB) || normB.includes(normA)) return 80;

  const tokA = distinctiveTokens(a);
  const tokB = distinctiveTokens(b);
  const setB = new Set(tokB);
  const shared = tokA.filter((t) => setB.has(t)).length;
  if (shared > 0) {
    return 40 + shared * 15;
  }

  // Handle combined spacing like "DirtBallers" vs "Dirt Ballers" or "RushNCrush" vs "Rush n Crush"
  const compactAllA = normA.replace(/\s+/g, '');
  const compactAllB = normB.replace(/\s+/g, '');
  const compactA = tokA.join('');
  const compactB = tokB.join('');
  if (
    (compactA.length >= 4 &&
      compactB.length >= 4 &&
      (compactA.includes(compactB) || compactB.includes(compactA))) ||
    (compactAllA.length >= 5 &&
      compactAllB.length >= 5 &&
      (compactAllA.includes(compactAllB) || compactAllB.includes(compactAllA)))
  ) {
    return 65;
  }

  // Handle minor typos / adjacent transpositions on distinctive tokens
  let fuzzyShared = 0;
  for (const ta of tokA) {
    if (ta.length < 4) continue;
    if (
      tokB.some((tb) => {
        if (tb.length < 4) return false;
        const maxDist = Math.min(ta.length, tb.length) >= 6 ? 2 : 1;
        return levenshtein(ta, tb) <= maxDist;
      })
    ) {
      fuzzyShared += 1;
    }
  }
  if (fuzzyShared > 0) {
    return 35 + fuzzyShared * 15;
  }

  return 0;
}

function hasUnmaskedNumericTeamId(rawHeaderChunk: string): boolean {
  return /\[Team\s+[I1l|]D\s*[:;]\s*\d{5,}\s*\]/i.test(String(rawHeaderChunk || ''));
}

function cleanTeamHeaderName(raw: string): string {
  return String(raw || '')
    .replace(/\[Team\s+[I1l|]D:[^\]]*\]/gi, '')
    .replace(/\[Team\s+[^\]]*\]/gi, '')
    .replace(/^[.,:;\-–—\s]+/, '')
    .replace(/\*+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function toIsoDate(raw: string): string {
  const m = String(raw || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return '';
  const mon = parseInt(m[1], 10);
  const day = parseInt(m[2], 10);
  let yr = parseInt(m[3], 10);
  if (yr < 100) yr += 2000;
  if (mon < 1 || mon > 12 || day < 1 || day > 31) return '';
  return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

interface WordRow {
  y0: number;
  y1: number;
  cy: number;
  text: string;
  words: OcrWord[];
}

function clusterWordsIntoRows(words: OcrWord[], yTolerance = 12): WordRow[] {
  if (words.length === 0) return [];
  const sorted = [...words].sort((a, b) => a.cy - b.cy || a.x0 - b.x0);
  const groups: OcrWord[][] = [];

  for (const w of sorted) {
    const last = groups[groups.length - 1];
    if (!last) {
      groups.push([w]);
      continue;
    }
    const avgCy = last.reduce((sum, item) => sum + item.cy, 0) / last.length;
    if (Math.abs(w.cy - avgCy) <= yTolerance) {
      last.push(w);
    } else {
      groups.push([w]);
    }
  }

  return groups
    .map((group) => {
      const ordered = [...group].sort((a, b) => a.x0 - b.x0);
      const y0 = Math.min(...ordered.map((w) => w.y0));
      const y1 = Math.max(...ordered.map((w) => w.y1));
      const cy = ordered.reduce((sum, w) => sum + w.cy, 0) / ordered.length;
      const text = ordered
        .map((w) => w.text.trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      return { y0, y1, cy, text, words: ordered };
    })
    .filter((r) => r.text.length > 0);
}

function groupPlayerRows(words: OcrWord[], yTolerance = 12): string[] {
  return clusterWordsIntoRows(words, yTolerance)
    .map((r) =>
      r.text
        .replace(/\bis\s+the\s+winner\b/gi, '')
        .replace(/^\*+\s*|\s*\*+$/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(
      (line) =>
        line.length >= 2 &&
        !/^[\*•\-–—|]+$/.test(line) &&
        !/^(winner|completed|default|retired|walkover|timed\s+match)$/i.test(line) &&
        !/^#?\s*[1-6]\s+(Singles|Doubles|Mixed)/i.test(line) &&
        !/Scoring\s+Format/i.test(line)
    );
}

export function parseScoreTotals(
  scoreText: string
): { winGames: number; loseGames: number; cleanText: string } | null {
  const normalized = scoreText.replace(/[—–]/g, '-');
  const matches = Array.from(normalized.matchAll(/(\d{1,2})\s*-\s*(\d{1,2})/g));
  if (matches.length === 0) return null;
  let winGames = 0;
  let loseGames = 0;
  for (const m of matches) {
    winGames += parseInt(m[1], 10);
    loseGames += parseInt(m[2], 10);
  }
  const cleanText = matches.map((m) => `${m[1]}-${m[2]}`).join(', ');
  return { winGames, loseGames, cleanText };
}

function countRosterHits(playerLines: string[], rosterNames: string[]): number {
  if (rosterNames.length === 0 || playerLines.length === 0) return 0;
  const normRoster = rosterNames.map((n) => normalizeAlpha(n)).filter(Boolean);
  let hits = 0;
  for (const line of playerLines) {
    const normLine = normalizeAlpha(line);
    if (!normLine) continue;
    const lineParts = normLine.split(' ');
    const matched = normRoster.some((r) => {
      if (r === normLine) return true;
      const rParts = r.split(' ');
      if (rParts.length >= 2 && lineParts.length >= 2) {
        return (
          rParts[0] === lineParts[0] &&
          rParts[rParts.length - 1][0] === lineParts[lineParts.length - 1][0]
        );
      }
      return rParts[0] === lineParts[0] && rParts[0].length >= 3;
    });
    if (matched) hits += 1;
  }
  return hits;
}

export function parseTennisLinkOcrData(
  fullText: string,
  blocks: OcrRawBlock[],
  teamName: string,
  rosterNames: string[] = []
): OcrParsedMatch {
  const lines: OcrLine[] = [];
  const allWords: OcrWord[] = [];
  let maxX = 1;

  for (const block of blocks) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const lineWords: OcrWord[] = [];
        for (const w of line.words || []) {
          const txt = String(w.text || '').trim();
          if (!txt) continue;
          const { x0, y0, x1, y1 } = w.bbox;
          if (x1 > maxX) maxX = x1;
          const wordObj: OcrWord = {
            text: txt,
            x0,
            y0,
            x1,
            y1,
            cx: (x0 + x1) / 2,
            cy: (y0 + y1) / 2
          };
          lineWords.push(wordObj);
          allWords.push(wordObj);
        }
        if (lineWords.length > 0) {
          lines.push({
            text: String(line.text || '').replace(/\s+/g, ' ').trim(),
            y0: line.bbox.y0,
            y1: line.bbox.y1,
            words: lineWords
          });
        }
      }
    }
  }

  lines.sort((a, b) => a.y0 - b.y0);

  // Estimate typical word height so row clustering scales cleanly across mobile, laptop, and retina screenshots
  const wordHeights = allWords
    .map((w) => w.y1 - w.y0)
    .filter((h) => h >= 6 && h <= 80)
    .sort((a, b) => a - b);
  const medianWordHeight =
    wordHeights.length > 0 ? wordHeights[Math.floor(wordHeights.length / 2)] : 16;
  const rowYTolerance = Math.max(4, Math.min(18, Math.round(medianWordHeight * 0.6)));
  const anchorYTolerance = Math.max(6, Math.min(20, Math.round(medianWordHeight * 0.85)));

  // 1. Extract Team A Vs. Team B from top header (handles "Vs.", "Vs,", "Vs")
  let homeTeam = '';
  let awayTeam = '';
  let homeHasNumericId = false;
  let awayHasNumericId = false;
  let vsLineY1 = 0;

  const vsLine = lines.find((l) => /\bVs[.,]?\s+/i.test(l.text));
  if (vsLine) {
    vsLineY1 = vsLine.y1;
    const parts = vsLine.text.split(/\bVs[.,]?\s+/i);
    if (parts.length >= 2) {
      const rawHome = parts[0];
      const rawAway = parts.slice(1).join(' ');
      homeHasNumericId = hasUnmaskedNumericTeamId(rawHome);
      awayHasNumericId = hasUnmaskedNumericTeamId(rawAway);
      homeTeam = cleanTeamHeaderName(rawHome);
      awayTeam = cleanTeamHeaderName(rawAway);
    }
  }

  // 2. Extract Date (prefer Date Match Played, fallback Date Scheduled)
  const playedMatch = fullText.match(/Date\s+Match\s+Played\s*[:;]\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
  const schedMatch = fullText.match(/Date\s+Scheduled\s*[:;]\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
  const anyDateMatch = fullText.match(/\b(\d{1,2}\/\d{1,2}\/20\d{2})\b/);
  const date = toIsoDate(playedMatch?.[1] || schedMatch?.[1] || anyDateMatch?.[1] || '');

  // 3. Find any OCR-detected Court Headers and Total Team Score boundary
  const courtHeaderRe = /^#?\s*([1-6])\s+(Singles|Doubles|Mixed)\b/i;
  const courtHeaders = lines.filter((l) => courtHeaderRe.test(l.text));

  const totalScoreLine = lines.find((l) => /Total\s+Team\s+Score/i.test(l.text));
  const totalScoreY = totalScoreLine ? totalScoreLine.y0 : Infinity;

  // 4. Locate Table Header Row (Winner | Home* | Assign | Away | Assign | Winning Team Score | Result)
  // Use header-exclusive keywords (Assign / Sports / Award / Winning / Score / Result) rather than
  // "Winner" so court rows containing "is the Winner" are never mistaken for table headers when
  // dark-blue court banners are skipped by OCR.
  const criteriaLine = lines.find((l) => /Match\s+Win\s+Criteria/i.test(l.text));
  const headerBandTop = criteriaLine ? criteriaLine.y1 - 2 : vsLineY1;
  const maxHeaderSearchY =
    courtHeaders.length > 0 ? courtHeaders[0].y0 + 4 : headerBandTop + Math.max(95, medianWordHeight * 6);
  const candidateHeaderWords = allWords.filter(
    (w) => w.y0 >= headerBandTop && w.y1 <= maxHeaderSearchY
  );

  const headerExclusiveAnchors = candidateHeaderWords.filter((w) =>
    /^(assign|winning|result|sports|award|score)$/i.test(w.text)
  );
  const headerBandBottom =
    courtHeaders.length > 0
      ? courtHeaders[0].y0 + 4
      : headerExclusiveAnchors.length > 0
        ? Math.max(...headerExclusiveAnchors.map((w) => w.y1)) + 4
        : maxHeaderSearchY;
  const headerWords = candidateHeaderWords.filter((w) => w.y1 <= headerBandBottom);

  const assignWords = headerWords
    .filter((w) => /^assign$/i.test(w.text))
    .sort((a, b) => a.x0 - b.x0);
  const winningWord = headerWords.find((w) => /^winning$/i.test(w.text));
  const resultWord = headerWords.find((w) => /^result$/i.test(w.text));

  const assign1X = assignWords[0] ? assignWords[0].x0 : maxX * 0.39;
  const assign2X = assignWords[1] ? assignWords[1].x0 : maxX * 0.69;

  const homeHeaderCandidates = headerWords
    .filter(
      (w) =>
        w.x0 > maxX * 0.12 &&
        w.x1 < assign1X - 4 &&
        !/^(winner|inner|sports|award)$/i.test(w.text)
    )
    .sort((a, b) => a.x0 - b.x0);
  const awayHeaderCandidates = headerWords
    .filter(
      (w) =>
        w.x0 > assign1X + 30 &&
        w.x1 < assign2X - 4 &&
        !/^(assign|sports|award|winning|team|score|result)$/i.test(w.text)
    )
    .sort((a, b) => a.x0 - b.x0);

  const homeColStartX = homeHeaderCandidates[0] ? homeHeaderCandidates[0].x0 : maxX * 0.175;
  const homeColEndX = assign1X;
  const awayColStartX = awayHeaderCandidates[0] ? awayHeaderCandidates[0].x0 : maxX * 0.465;
  const awayColEndX = assign2X;
  const scoreColStartX = winningWord ? winningWord.x0 : maxX * 0.76;
  const resultColStartX = resultWord ? resultWord.x0 : maxX * 0.89;

  const tableDataTopY =
    courtHeaders.length > 0
      ? courtHeaders[0].y1
      : headerExclusiveAnchors.length > 0
        ? Math.max(...headerExclusiveAnchors.map((w) => w.y1)) + 2
        : headerWords.length > 0
          ? Math.max(...headerWords.map((w) => w.y1)) + 2
          : vsLineY1 + 80;

  // 5. Find EVERY court row anchor using the Score / Result columns!
  // Even if dark-blue court banners are skipped by OCR, every court row has a score (e.g. "8-7")
  // or a Result word ("Completed", "Default", "Retired", "Timed") on its top line.
  const scoreColWords = allWords.filter(
    (w) =>
      w.cy >= tableDataTopY &&
      w.cy < totalScoreY &&
      w.x0 >= scoreColStartX - 24 &&
      w.x0 < resultColStartX - 6
  );
  const resultColWords = allWords.filter(
    (w) =>
      w.cy >= tableDataTopY &&
      w.cy < totalScoreY &&
      w.x0 >= resultColStartX - 18 &&
      /^(completed|default|retired|walkover|timed)/i.test(w.text)
  );

  const scoreRows = clusterWordsIntoRows(scoreColWords, anchorYTolerance).filter((r) =>
    /\d{1,2}\s*[-–—]\s*\d{1,2}/.test(r.text)
  );
  const resultRows = clusterWordsIntoRows(resultColWords, anchorYTolerance);

  // Combine score rows and any unmatched result rows (e.g., Default without a numeric score)
  const courtAnchors: Array<{ y0: number; y1: number; scoreText: string }> = scoreRows.map((r) => ({
    y0: r.y0,
    y1: r.y1,
    scoreText: r.text
  }));
  for (const rr of resultRows) {
    const alreadyHas = courtAnchors.some((a) => Math.abs(a.y0 - rr.y0) <= anchorYTolerance + 4);
    if (!alreadyHas) {
      courtAnchors.push({ y0: rr.y0, y1: rr.y1, scoreText: '' });
    }
  }
  courtAnchors.sort((a, b) => a.y0 - b.y0);

  // 6. Segment words into court bands using courtAnchors
  interface RawBand {
    detectedFormat: 'Doubles' | 'Singles' | 'Mixed' | null;
    detectedLabel: string | null;
    winnerText: string;
    homePlayers: string[];
    awayPlayers: string[];
    scoreText: string;
  }

  const rawBands: RawBand[] = [];
  const topPad = Math.max(4, Math.round(medianWordHeight * 0.5));
  const bottomGap = Math.max(8, Math.round(medianWordHeight * 1.0));

  for (let i = 0; i < courtAnchors.length; i++) {
    const anchor = courtAnchors[i];
    const prevAnchorBottom = i > 0 ? courtAnchors[i - 1].y1 : headerBandTop;
    const nextAnchorTop = i + 1 < courtAnchors.length ? courtAnchors[i + 1].y0 : totalScoreY;

    // Check if an OCR-detected court banner sits immediately above this anchor
    const bannerAbove = [...courtHeaders]
      .reverse()
      .find((h) => h.y0 >= prevAnchorBottom - 4 && h.y1 <= anchor.y0 + 6);

    // Check if an OCR-detected court banner sits below this anchor before the next anchor
    const bannerBelow = courtHeaders.find(
      (h) => h.y0 > anchor.y1 && h.y0 < nextAnchorTop
    );

    const bandTop = anchor.y0 - topPad;
    const bandBottom = bannerBelow
      ? bannerBelow.y0 - 2
      : i + 1 < courtAnchors.length
        ? nextAnchorTop - bottomGap
        : totalScoreY - 2;

    let detectedFormat: 'Doubles' | 'Singles' | 'Mixed' | null = null;
    let detectedLabel: string | null = null;
    if (bannerAbove) {
      const m = bannerAbove.text.match(courtHeaderRe);
      if (m) {
        const fmtLower = m[2].toLowerCase();
        detectedFormat =
          fmtLower === 'singles' ? 'Singles' : fmtLower === 'mixed' ? 'Mixed' : 'Doubles';
        detectedLabel = `#${m[1]} ${detectedFormat}`;
      }
    }

    const bandWords = allWords.filter((w) => w.cy >= bandTop && w.cy < bandBottom);

    const winnerWords = bandWords.filter((w) => w.x0 < homeColStartX - 4);
    const homeWords = bandWords.filter((w) => w.x0 >= homeColStartX - 4 && w.x0 < homeColEndX - 4);
    const awayWords = bandWords.filter((w) => w.x0 >= awayColStartX - 4 && w.x0 < awayColEndX - 4);

    const winnerText = clusterWordsIntoRows(winnerWords, rowYTolerance)
      .map((r) => r.text)
      .join(' ');
    const homePlayers = groupPlayerRows(homeWords, rowYTolerance);
    const awayPlayers = groupPlayerRows(awayWords, rowYTolerance);

    rawBands.push({
      detectedFormat,
      detectedLabel,
      winnerText,
      homePlayers,
      awayPlayers,
      scoreText: anchor.scoreText
    });
  }

  // 7. Determine ourTeamSide ('home' | 'away') using team name, roster hits, and unmasked TennisLink Team ID
  const homeTeamScore = teamSimilarityScore(homeTeam, teamName);
  const awayTeamScore = teamSimilarityScore(awayTeam, teamName);
  let ourTeamSide: 'home' | 'away' = 'home';

  if (awayTeamScore > homeTeamScore && awayTeamScore >= 35) {
    ourTeamSide = 'away';
  } else if (homeTeamScore > awayTeamScore && homeTeamScore >= 35) {
    ourTeamSide = 'home';
  } else {
    let decidedByRoster = false;
    if (rosterNames.length > 0) {
      const allHomePlayers = rawBands.flatMap((b) => b.homePlayers);
      const allAwayPlayers = rawBands.flatMap((b) => b.awayPlayers);
      const homeHits = countRosterHits(allHomePlayers, rosterNames);
      const awayHits = countRosterHits(allAwayPlayers, rosterNames);
      if (awayHits > homeHits) {
        ourTeamSide = 'away';
        decidedByRoster = true;
      } else if (homeHits > awayHits) {
        ourTeamSide = 'home';
        decidedByRoster = true;
      }
    }

    // TennisLink masks opponent Team IDs as [Team ID:******] while showing our numeric Team ID
    if (!decidedByRoster && homeHasNumericId !== awayHasNumericId) {
      ourTeamSide = awayHasNumericId ? 'away' : 'home';
    } else if (!decidedByRoster && awayTeamScore > homeTeamScore) {
      ourTeamSide = 'away';
    }
  }

  const opponent = (ourTeamSide === 'home' ? awayTeam : homeTeam) || 'Opponent';

  // 8. Build final courts with auto-inferred labels when blue banners were skipped by OCR
  const formatCounters: Record<'Singles' | 'Doubles' | 'Mixed', number> = {
    Singles: 0,
    Doubles: 0,
    Mixed: 0
  };

  const courts: OcrParsedCourt[] = rawBands.map((band) => {
    const inferredFormat: 'Doubles' | 'Singles' | 'Mixed' =
      band.detectedFormat ||
      (Math.max(band.homePlayers.length, band.awayPlayers.length) >= 2 ? 'Doubles' : 'Singles');

    formatCounters[inferredFormat] += 1;
    const courtLabel = band.detectedLabel || `#${formatCounters[inferredFormat]} ${inferredFormat}`;

    const cleanWinner = band.winnerText
      .replace(/\bis\s+the(?:\s+winner)?\b/gi, '')
      .replace(/\bwinner\b/gi, '')
      .trim();
    const winHomeScore = teamSimilarityScore(cleanWinner, homeTeam);
    const winAwayScore = teamSimilarityScore(cleanWinner, awayTeam);
    let courtWinnerSide: 'home' | 'away' | 'unknown' = 'unknown';
    if (winHomeScore > winAwayScore && winHomeScore > 0) courtWinnerSide = 'home';
    else if (winAwayScore > winHomeScore && winAwayScore > 0) courtWinnerSide = 'away';

    const parsedScore = parseScoreTotals(band.scoreText);
    let ourScore = '';
    let oppScore = '';
    let winningTeamScore = '';

    if (parsedScore) {
      winningTeamScore = parsedScore.cleanText;
      const hi = Math.max(parsedScore.winGames, parsedScore.loseGames);
      const lo = Math.min(parsedScore.winGames, parsedScore.loseGames);
      if (courtWinnerSide === ourTeamSide) {
        ourScore = String(hi);
        oppScore = String(lo);
      } else if (courtWinnerSide !== 'unknown') {
        ourScore = String(lo);
        oppScore = String(hi);
      } else {
        ourScore = String(parsedScore.winGames);
        oppScore = String(parsedScore.loseGames);
      }
    }

    const ourPlayers = ourTeamSide === 'home' ? band.homePlayers : band.awayPlayers;

    return {
      format: inferredFormat,
      courtLabel,
      ourPlayers,
      courtWinnerSide,
      winningTeamScore,
      ourScore,
      oppScore
    };
  });

  // 9. Parse Total Team Score -> Games row and cross-verify against the exact sum of court games
  let ourTotalGames = '';
  let oppTotalGames = '';
  if (totalScoreY < Infinity) {
    const gamesLine = lines.find((l) => l.y0 >= totalScoreY && /^Games\b/i.test(l.text));
    if (gamesLine) {
      const nums = gamesLine.text.match(/\d{1,3}/g);
      if (nums && nums.length >= 2) {
        ourTotalGames = ourTeamSide === 'home' ? nums[0] : nums[1];
        oppTotalGames = ourTeamSide === 'home' ? nums[1] : nums[0];
      }
    }
  }

  let courtOurSum = 0;
  let courtOppSum = 0;
  let scoredCourtCount = 0;
  for (const c of courts) {
    const o = parseInt(c.ourScore, 10);
    const a = parseInt(c.oppScore, 10);
    if (!Number.isNaN(o) && !Number.isNaN(a)) {
      courtOurSum += o;
      courtOppSum += a;
      scoredCourtCount += 1;
    }
  }

  // When every parsed court has valid scores, their sum is mathematically exact and immune
  // to clipped bottom rows (e.g. a cropped "28" misread by OCR as "78").
  if (courts.length > 0 && scoredCourtCount === courts.length) {
    ourTotalGames = String(courtOurSum);
    oppTotalGames = String(courtOppSum);
  } else if ((!ourTotalGames || !oppTotalGames) && scoredCourtCount > 0) {
    ourTotalGames = String(courtOurSum);
    oppTotalGames = String(courtOppSum);
  }

  return {
    date,
    homeTeam,
    awayTeam,
    ourTeamSide,
    opponent,
    ourTotalGames,
    oppTotalGames,
    courts
  };
}

export async function parseTennisLinkScreenshotOcr(
  imageBuffer: Buffer,
  teamName: string,
  rosterNames: string[] = []
): Promise<OcrParsedMatch> {
  return runSerializedOcr(async () => {
    const worker = await getOcrWorker();
    try {
      const recognized = await worker.recognize(imageBuffer, {}, { blocks: true, text: true });
      const fullText = recognized.data.text || '';
      const blocks = recognized.data.blocks || [];
      return parseTennisLinkOcrData(fullText, blocks, teamName, rosterNames);
    } catch (err) {
      sharedWorkerPromise = null;
      await worker.terminate().catch(() => {});
      throw err;
    }
  });
}
