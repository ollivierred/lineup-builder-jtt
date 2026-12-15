import type { AppTheme, Court, Player, Team } from '../types';
import { formatCourtMatchup, isTeamInPracticeMode, splitCourtSides } from './teamHelpers';
import {
  PRACTICE_ROUND_SLOTS,
  computePracticeScorecardStats,
  formatPracticeRoundStamp,
  formatPracticeScheduleLine
} from './practicePools';

interface ScorecardImageInput {
  team: Team;
  doublesCourts: Court[];
  singlesCourts: Court[];
  subs: Player[];
  ourGames: number;
  oppGames: number;
  theme: AppTheme;
}

const FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function sanitizeFileSegment(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function renderScorecardCanvas({
  team,
  doublesCourts,
  singlesCourts,
  subs,
  ourGames,
  oppGames,
  theme
}: ScorecardImageInput): HTMLCanvasElement {
  const m = team.matchInfo;
  const isPractice = isTeamInPracticeMode(team);
  const practiceStats = isPractice ? computePracticeScorecardStats(team) : null;
  const practiceHasPools = Boolean(
    isPractice &&
      practiceStats &&
      practiceStats.pools.length > 0 &&
      team.courts.some((c) => Boolean(c.poolName?.trim()))
  );

  const sections = isPractice
    ? practiceHasPools && practiceStats
      ? [
          ...practiceStats.pools
            .map((pool) => {
              const orderedPoolCourts = PRACTICE_ROUND_SLOTS.flatMap(
                (slot) => pool.courtsByRound[slot] || []
              );
              const courtSuffix =
                pool.courtLabels.length > 0 ? ` · ${pool.courtLabels.join(' & ')}` : '';
              return {
                title: `${pool.poolName.toUpperCase()}${courtSuffix.toUpperCase()}`,
                courts: orderedPoolCourts
              };
            })
            .filter((sec) => sec.courts.length > 0),
          ...(() => {
            const unpooled = PRACTICE_ROUND_SLOTS.flatMap((slot) =>
              team.courts.filter((c) => !c.poolName?.trim() && c.timeSlot === slot)
            );
            return unpooled.length > 0 ? [{ title: 'OPEN COURTS', courts: unpooled }] : [];
          })()
        ]
      : PRACTICE_ROUND_SLOTS.map((slot) => {
          const slotCourts = team.courts.filter((c) => c.timeSlot === slot);
          return {
            title: formatPracticeRoundStamp(team, slot, slotCourts[0]).toUpperCase(),
            courts: slotCourts
          };
        }).filter((sec) => sec.courts.length > 0)
    : [
        { title: `${m.doublesTime || 'Time TBD'} · DOUBLES`, courts: doublesCourts },
        { title: `${m.singlesTime || 'Time TBD'} · SINGLES`, courts: singlesCourts }
      ].filter((sec) => sec.courts.length > 0);

  const scale = 2;
  const width = 800;
  const outerPad = 32;
  const cardX = outerPad;
  const cardW = width - outerPad * 2;
  const headerH = 196;
  const sectionHeaderH = 44;

  const getCourtRowHeight = (court: Court) => {
    const playerLines = Math.max(1, splitCourtSides(court, team).sideSize);
    const hasTb = Boolean(court.ourTb || court.oppTb);
    return Math.max(hasTb ? 106 : 96, 56 + playerLines * 24);
  };

  // Measure subs height using a scratch context
  const scratch = document.createElement('canvas').getContext('2d');
  let subsLines: string[] = [];
  if (subs.length > 0 && scratch) {
    scratch.font = `500 15px ${FONT_STACK}`;
    subsLines = wrapLines(scratch, `Matchplay / Subs: ${subs.map((s) => s.name).join(', ')}`, cardW - 56);
  }
  const subsH = subsLines.length > 0 ? 32 + subsLines.length * 22 : 0;

  let bodyH = 0;
  sections.forEach((sec) => {
    bodyH += sectionHeaderH;
    sec.courts.forEach((c) => {
      bodyH += getCourtRowHeight(c);
    });
  });

  const cardH = headerH + bodyH + subsH;
  const footerNoteH = 38;
  const height = outerPad + cardH + footerNoteH + 16;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.scale(scale, scale);
  ctx.textBaseline = 'middle';

  // Background canvas
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(0, 0, width, height);

  // Soft shadow behind main card
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, cardX, outerPad, cardW, cardH, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Clip all content inside rounded card
  ctx.save();
  drawRoundedRect(ctx, cardX, outerPad, cardW, cardH, 24);
  ctx.clip();

  // HEADER BANNER
  ctx.fillStyle = theme.dark900;
  ctx.fillRect(cardX, outerPad, cardW, headerH);

  // Top row: Kicker + pill badge
  ctx.font = `800 13px ${FONT_STACK}`;
  ctx.fillStyle = theme.accent400;
  ctx.textAlign = 'left';
  ctx.fillText(
    isPractice ? '3-ROUND PRACTICE MATCHPLAY' : 'JTT MATCH SCORECARD',
    cardX + 28,
    outerPad + 34
  );

  const badgeText = isPractice ? 'PRACTICE' : (m.homeAway || 'Home').toUpperCase();
  ctx.font = `900 12px ${FONT_STACK}`;
  const badgeW = Math.max(66, ctx.measureText(badgeText).width + 24);
  const badgeX = cardX + cardW - 28 - badgeW;
  const badgeY = outerPad + 21;
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, 26, 13);
  ctx.fillStyle = theme.accent400;
  ctx.fill();
  ctx.fillStyle = theme.accentText;
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + 13.5);

  const centerX = cardX + cardW / 2;

  if (isPractice && practiceStats) {
    // Session Title
    ctx.font = `800 22px ${FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    const sessionTitle = (m.opponent || '').trim() || team.name || 'Club Practice';
    ctx.fillText(truncateText(ctx, sessionTitle, cardW - 56), centerX, outerPad + 72);

    // Completed / Total matches
    ctx.font = `900 36px ${FONT_STACK}`;
    ctx.fillStyle =
      practiceStats.totalMatches > 0 &&
      practiceStats.completedMatches === practiceStats.totalMatches
        ? theme.accent400
        : '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(
      `${practiceStats.completedMatches} / ${practiceStats.totalMatches} MATCHES`,
      centerX,
      outerPad + 116
    );

    // Date, Location & Ordered Schedule line
    ctx.font = `600 13px ${FONT_STACK}`;
    ctx.fillStyle = '#CBD5E1';
    ctx.textAlign = 'center';
    const locLine = `${m.date || 'Practice Day'} · ${m.location.trim() || 'Location TBD'}`;
    ctx.fillText(truncateText(ctx, locLine, cardW - 56), centerX, outerPad + 150);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(truncateText(ctx, formatPracticeScheduleLine(team), cardW - 56), centerX, outerPad + 172);
  } else {
    // Matchup row: Team vs Opponent
    const matchupY = outerPad + 74;
    const maxTeamNameW = cardW / 2 - 54;
    ctx.font = `800 21px ${FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'right';
    ctx.fillText(truncateText(ctx, team.name || 'My JTT Team', maxTeamNameW), centerX - 24, matchupY);

    ctx.font = `700 14px ${FONT_STACK}`;
    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'center';
    ctx.fillText('vs', centerX, matchupY);

    ctx.font = `800 21px ${FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, m.opponent.trim() || 'Opponent', maxTeamNameW), centerX + 24, matchupY);

    // Total Games Won Score
    const scoreY = outerPad + 124;
    ctx.font = `900 44px ${FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = ourGames > oppGames ? theme.accent400 : '#FFFFFF';
    ctx.fillText(String(ourGames), centerX - 20, scoreY);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748B';
    ctx.fillText('-', centerX, scoreY - 2);

    ctx.textAlign = 'left';
    ctx.fillStyle = oppGames > ourGames ? theme.accent400 : '#FFFFFF';
    ctx.fillText(String(oppGames), centerX + 20, scoreY);

    // Date & Location line
    ctx.font = `600 14px ${FONT_STACK}`;
    ctx.fillStyle = '#CBD5E1';
    ctx.textAlign = 'center';
    const metaLine = `${m.date || 'Match Day'} · ${m.location.trim() || 'Location TBD'}`;
    ctx.fillText(truncateText(ctx, metaLine, cardW - 56), centerX, outerPad + 168);
  }

  // SECTIONS & COURTS
  let y = outerPad + headerH;
  sections.forEach((sec) => {
    // Section header strip
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(cardX, y, cardW, sectionHeaderH);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cardX, y + sectionHeaderH);
    ctx.lineTo(cardX + cardW, y + sectionHeaderH);
    ctx.stroke();

    ctx.font = `800 13px ${FONT_STACK}`;
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'left';
    ctx.fillText(sec.title, cardX + 28, y + sectionHeaderH / 2);
    y += sectionHeaderH;

    sec.courts.forEach((c, idx) => {
      const rowH = getCourtRowHeight(c);
      const matchup = formatCourtMatchup(team, c, 'Open');
      const ourNames = matchup.sideANames;
      const oppNames = (c.oppNames || []).filter(Boolean);
      const oVal = parseInt(c.ourScore, 10);
      const aVal = parseInt(c.oppScore, 10);
      const weWon = !Number.isNaN(oVal) && !Number.isNaN(aVal) && oVal > aVal;
      const sideBWon =
        matchup.isHeadToHead && !Number.isNaN(oVal) && !Number.isNaN(aVal) && aVal > oVal;
      const hasTb = Boolean(c.ourTb || c.oppTb);

      // Row background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cardX, y, cardW, rowH);

      // Court Label
      const leftX = cardX + 28;
      const maxNameW = cardW - 210;
      ctx.font = `800 12px ${FONT_STACK}`;
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'left';
      const displayLabel = isPractice
        ? practiceHasPools
          ? `${formatPracticeRoundStamp(team, c.timeSlot, c)} · ${c.label}`
          : c.poolName?.trim()
            ? `${c.poolName.trim()} · ${c.label}`
            : c.label
        : c.label;
      ctx.fillText(displayLabel.toUpperCase(), leftX, y + 22);

      // Player names
      ctx.font = `800 17px ${FONT_STACK}`;
      ctx.fillStyle = '#0F172A';
      ourNames.forEach((name, nIdx) => {
        ctx.fillText(truncateText(ctx, name, maxNameW), leftX, y + 46 + nIdx * 23);
      });

      // Opponent line
      ctx.font = `500 14px ${FONT_STACK}`;
      ctx.fillStyle = '#64748B';
      const oppLine = matchup.isHeadToHead
        ? `vs ${matchup.sideBText}`
        : `vs ${oppNames.length > 0 ? oppNames.join(' / ') : '—'}`;
      ctx.fillText(truncateText(ctx, oppLine, maxNameW), leftX, y + 48 + ourNames.length * 23);

      // Score boxes on the right
      const boxSize = 48;
      const rightEdge = cardX + cardW - 28;
      const oppBoxX = rightEdge - boxSize;
      const ourBoxX = oppBoxX - 24 - boxSize;
      const boxY = y + (hasTb ? (rowH - boxSize - 18) / 2 : (rowH - boxSize) / 2);

      // Our score box
      drawRoundedRect(ctx, ourBoxX, boxY, boxSize, boxSize, 12);
      ctx.fillStyle = weWon ? 'rgba(16, 185, 129, 0.14)' : '#F8FAFC';
      ctx.fill();
      ctx.strokeStyle = weWon ? 'rgba(16, 185, 129, 0.45)' : '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = `900 22px ${FONT_STACK}`;
      ctx.fillStyle = weWon ? '#059669' : c.ourScore ? '#0F172A' : '#94A3B8';
      ctx.textAlign = 'center';
      ctx.fillText(c.ourScore || '–', ourBoxX + boxSize / 2, boxY + boxSize / 2 + 1);

      // Dash between scores
      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('-', ourBoxX + boxSize + 12, boxY + boxSize / 2);

      // Opponent score box
      drawRoundedRect(ctx, oppBoxX, boxY, boxSize, boxSize, 12);
      ctx.fillStyle = sideBWon ? 'rgba(16, 185, 129, 0.14)' : '#F8FAFC';
      ctx.fill();
      ctx.strokeStyle = sideBWon ? 'rgba(16, 185, 129, 0.45)' : '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = `900 22px ${FONT_STACK}`;
      ctx.fillStyle = sideBWon ? '#059669' : c.oppScore ? '#0F172A' : '#94A3B8';
      ctx.textAlign = 'center';
      ctx.fillText(c.oppScore || '–', oppBoxX + boxSize / 2, boxY + boxSize / 2 + 1);

      // Tiebreak caption
      if (hasTb) {
        ctx.font = `700 12px ${FONT_STACK}`;
        ctx.fillStyle = '#64748B';
        ctx.textAlign = 'center';
        ctx.fillText(
          `TB ${c.ourTb || '0'}-${c.oppTb || '0'}`,
          ourBoxX + (rightEdge - ourBoxX) / 2,
          boxY + boxSize + 14
        );
      }

      // Row divider
      if (idx < sec.courts.length - 1 || subsH > 0) {
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cardX, y + rowH);
        ctx.lineTo(cardX + cardW, y + rowH);
        ctx.stroke();
      }

      y += rowH;
    });
  });

  // Subs footer inside card
  if (subsH > 0) {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(cardX, y, cardW, subsH);
    ctx.font = `600 14px ${FONT_STACK}`;
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'left';
    subsLines.forEach((line, lIdx) => {
      ctx.fillText(line, cardX + 28, y + 22 + lIdx * 22);
    });
  }

  ctx.restore();

  // Crisp card outline
  drawRoundedRect(ctx, cardX, outerPad, cardW, cardH, 24);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Quiet bottom caption
  ctx.font = `600 12px ${FONT_STACK}`;
  ctx.fillStyle = '#64748B';
  ctx.textAlign = 'center';
  ctx.fillText('Court Captain', centerX, outerPad + cardH + 26);

  return canvas;
}

export async function shareOrDownloadScorecardImage(
  input: ScorecardImageInput
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const canvas = renderScorecardCanvas(input);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Could not generate scorecard image'));
    }, 'image/png');
  });

  const teamSlug = sanitizeFileSegment(input.team.name || 'team') || 'team';
  const dateSlug = sanitizeFileSegment(input.team.matchInfo.date || '') || 'match';
  const filename = `court-captain-scorecard-${teamSlug}-${dateSlug}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };

  if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({
        title: `${input.team.name} Scorecard`,
        files: [file]
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to download if native share fails
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
