import type { Court, Player, Team } from '../types';
import {
  PRACTICE_ROUND_SLOTS,
  computePracticeScorecardStats,
  formatPracticeScheduleLine,
  formatRoundDuration,
  formatWarmupWindow,
  getPracticePoolByes,
  getPracticeRoundLabel,
  getPracticeRoundTimes
} from './practicePools';
import { formatCourtMatchup } from './teamHelpers';

interface MatchplaySheetImageInput {
  team: Team;
  subs: Player[];
  mode: 'coach' | 'court';
  poolName?: string;
  blankScores?: boolean;
}

const FONT_STACK =
  '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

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

function sanitizeFileSegment(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

interface SheetBlock {
  title: string;
  subtitle?: string;
  rows: Array<{
    roundLabel: string;
    sideA: string;
    sideB: string;
    scoreA: string;
    scoreB: string;
    byeText?: string;
  }>;
}

export function renderMatchplaySheetCanvas({
  team,
  subs,
  mode,
  poolName,
  blankScores = true
}: MatchplaySheetImageInput): HTMLCanvasElement {
  const m = team.matchInfo;
  const times = getPracticeRoundTimes(team);
  const stats = computePracticeScorecardStats(team);
  const activeSlots = PRACTICE_ROUND_SLOTS.slice(0, times.roundCount);
  const hasPools =
    stats.pools.length > 0 && team.courts.some((c) => Boolean(c.poolName?.trim()));

  const blocks: SheetBlock[] = [];

  if (hasPools) {
    const targetPools =
      mode === 'court' && poolName
        ? stats.pools.filter((p) => p.poolName === poolName)
        : stats.pools;

    targetPools.forEach((pool) => {
      const displayPool = pool.poolName.replace(/^Pool\s+/i, 'Group ');
      const courtsText = pool.courtLabels.length > 0 ? pool.courtLabels.join(' & ') : '';
      const rows: SheetBlock['rows'] = [];

      activeSlots.forEach((slot) => {
        const roundCourts = pool.courtsByRound[slot] || [];
        const byes = pool.byesByRound[slot] || [];
        const roundLabel = getPracticeRoundLabel(slot);
        roundCourts.forEach((c, idx) => {
          const matchup = formatCourtMatchup(team, c, 'Open');
          rows.push({
            roundLabel: roundCourts.length > 1 ? `${roundLabel} · ${c.label}` : roundLabel,
            sideA: c.isDefaulted ? 'Defaulted' : matchup.sideAText,
            sideB: matchup.isHeadToHead ? matchup.sideBText : (c.oppNames || []).filter(Boolean).join(' / ') || 'Open',
            scoreA: blankScores ? '' : c.ourScore.trim(),
            scoreB: blankScores ? '' : c.oppScore.trim(),
            byeText: idx === roundCourts.length - 1 && byes.length > 0 ? `Bye: ${byes.map((b) => b.name).join(', ')}` : undefined
          });
        });
      });

      if (rows.length > 0) {
        blocks.push({
          title: courtsText ? `${displayPool.toUpperCase()} — ${courtsText.toUpperCase()}` : displayPool.toUpperCase(),
          subtitle: pool.players.map((p) => p.name).join(' · '),
          rows
        });
      }
    });

    if (mode === 'coach') {
      const unpooled = team.courts.filter((c) => !c.poolName?.trim());
      if (unpooled.length > 0) {
        const rows: SheetBlock['rows'] = [];
        activeSlots.forEach((slot) => {
          unpooled
            .filter((c) => c.timeSlot === slot)
            .forEach((c: Court) => {
              const matchup = formatCourtMatchup(team, c, 'Open');
              rows.push({
                roundLabel: `${getPracticeRoundLabel(slot)} · ${c.label}`,
                sideA: c.isDefaulted ? 'Defaulted' : matchup.sideAText,
                sideB: matchup.isHeadToHead ? matchup.sideBText : 'Open',
                scoreA: blankScores ? '' : c.ourScore.trim(),
                scoreB: blankScores ? '' : c.oppScore.trim()
              });
            });
        });
        if (rows.length > 0) {
          blocks.push({ title: 'OPEN COURTS', rows });
        }
      }
    }
  } else {
    const rows: SheetBlock['rows'] = [];
    activeSlots.forEach((slot) => {
      const slotCourts = team.courts.filter((c) => c.timeSlot === slot);
      const byes: string[] = [];
      stats.pools.forEach((p) => {
        getPracticePoolByes(team, p.poolName, slot).forEach((b) => byes.push(b.name));
      });
      slotCourts.forEach((c, idx) => {
        const matchup = formatCourtMatchup(team, c, 'Open');
        rows.push({
          roundLabel: `${getPracticeRoundLabel(slot)} · ${c.label}`,
          sideA: c.isDefaulted ? 'Defaulted' : matchup.sideAText,
          sideB: matchup.isHeadToHead ? matchup.sideBText : 'Open',
          scoreA: blankScores ? '' : c.ourScore.trim(),
          scoreB: blankScores ? '' : c.oppScore.trim(),
          byeText: idx === slotCourts.length - 1 && byes.length > 0 ? `Bye: ${byes.join(', ')}` : undefined
        });
      });
    });
    if (rows.length > 0) {
      blocks.push({ title: 'MATCHPLAY COURTS', rows });
    }
  }

  const width = 920;
  const pad = 40;
  const contentW = width - pad * 2;
  const headerH = 148;
  const rowH = mode === 'court' ? 84 : 74;
  const blockHeaderH = mode === 'court' ? 60 : 52;
  const blockGap = 24;

  let bodyH = 0;
  blocks.forEach((b, idx) => {
    const rowsH = b.rows.reduce((sum, r) => sum + rowH + (r.byeText ? 22 : 0), 0);
    bodyH += blockHeaderH + rowsH + (idx < blocks.length - 1 ? blockGap : 0);
  });

  const subsH = mode === 'coach' && subs.length > 0 ? 52 : 0;
  const footerH = 44;
  const totalH = Math.max(460, pad + headerH + 20 + bodyH + subsH + footerH + pad);

  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = totalH * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);

  // Clean crisp white paper canvas
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalH);

  // Header block
  drawRoundedRect(ctx, pad, pad, contentW, headerH, 16);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.stroke();

  const sessionTitle = (m.opponent || '').trim() || team.name || 'Club Matchplay';
  const kicker = mode === 'court' ? 'COURT SHEET · MATCHPLAY' : 'COACH MASTER SHEET · MATCHPLAY';

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#475569';
  ctx.font = `800 12px ${FONT_STACK}`;
  ctx.fillText(kicker, pad + 24, pad + 32);

  ctx.fillStyle = '#0F172A';
  ctx.font = `900 26px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, sessionTitle, contentW - 220), pad + 24, pad + 66);

  const metaParts = [m.date || 'Matchplay', (m.location || '').trim(), times.timeWindow].filter(Boolean);
  ctx.fillStyle = '#334155';
  ctx.font = `700 14px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, metaParts.join('  ·  '), contentW - 48), pad + 24, pad + 94);

  const pacingLine = formatPracticeScheduleLine(team);
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 14px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, pacingLine, contentW - 48), pad + 24, pad + 124);

  // Right-side summary badge on header
  const warmupText = formatWarmupWindow(times.warmup) || 'None';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.fillText(
    `${times.roundCount} ${times.roundCount === 1 ? 'Round' : 'Rounds'} · ${formatRoundDuration(times.roundDurationMinutes)}`,
    pad + contentW - 24,
    pad + 32
  );
  if (mode === 'coach') {
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 13px ${FONT_STACK}`;
    ctx.fillText(`Warmup: ${warmupText}`, pad + contentW - 24, pad + 56);
  }

  let y = pad + headerH + 20;

  blocks.forEach((block) => {
    const rowsH = block.rows.reduce((sum, r) => sum + rowH + (r.byeText ? 22 : 0), 0);
    const blockH = blockHeaderH + rowsH;

    drawRoundedRect(ctx, pad, y, contentW, blockH, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Group Title Bar
    ctx.save();
    drawRoundedRect(ctx, pad, y, contentW, blockH, 14);
    ctx.clip();
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(pad, y, contentW, blockHeaderH);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${mode === 'court' ? 18 : 16}px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, block.title, contentW - 40), pad + 20, y + (block.subtitle ? 26 : 32));

    if (block.subtitle) {
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 12px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, block.subtitle, contentW - 40), pad + 20, y + 46);
    }

    let rowY = y + blockHeaderH;
    block.rows.forEach((row, rIdx) => {
      const thisRowH = rowH + (row.byeText ? 22 : 0);
      if (rIdx > 0) {
        ctx.beginPath();
        ctx.moveTo(pad, rowY);
        ctx.lineTo(pad + contentW, rowY);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Round label
      ctx.textAlign = 'left';
      ctx.fillStyle = '#475569';
      ctx.font = `800 12px ${FONT_STACK}`;
      ctx.fillText(row.roundLabel.toUpperCase(), pad + 20, rowY + 22);

      // Side A / Side B
      const scoreBoxAreaW = 170;
      const namesMaxW = contentW - scoreBoxAreaW - 44;
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 ${mode === 'court' ? 17 : 15}px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, row.sideA, namesMaxW), pad + 20, rowY + 46);

      ctx.fillStyle = '#475569';
      ctx.font = `700 ${mode === 'court' ? 15 : 14}px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, `vs ${row.sideB}`, namesMaxW), pad + 20, rowY + 67);

      if (row.byeText) {
        ctx.fillStyle = '#64748B';
        ctx.font = `700 12px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, row.byeText, namesMaxW), pad + 20, rowY + 88);
      }

      // Write-in Score Boxes
      const boxW = 54;
      const boxH = 42;
      const boxY = rowY + Math.round((rowH - boxH) / 2);
      const box2X = pad + contentW - 20 - boxW;
      const box1X = box2X - 24 - boxW;

      [
        { x: box1X, val: row.scoreA },
        { x: box2X, val: row.scoreB }
      ].forEach((b) => {
        drawRoundedRect(ctx, b.x, boxY, boxW, boxH, 8);
        ctx.fillStyle = '#F8FAFC';
        ctx.fill();
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        if (b.val) {
          ctx.textAlign = 'center';
          ctx.fillStyle = '#0F172A';
          ctx.font = `900 18px ${FONT_STACK}`;
          ctx.fillText(b.val, b.x + boxW / 2, boxY + 27);
        }
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748B';
      ctx.font = `800 18px ${FONT_STACK}`;
      ctx.fillText('–', box1X + boxW + 12, boxY + 26);

      rowY += thisRowH;
    });

    y += blockH + blockGap;
  });

  if (mode === 'coach' && subs.length > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#334155';
    ctx.font = `700 13px ${FONT_STACK}`;
    ctx.fillText(
      truncateText(ctx, `Bench / Rotating: ${subs.map((s) => s.name).join(' · ')}`, contentW),
      pad,
      y + 12
    );
    y += 40;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 12px ${FONT_STACK}`;
  ctx.fillText('Court Captain · Matchplay Sheet', width / 2, totalH - 20);

  return canvas;
}

export async function shareOrDownloadMatchplaySheetImage(
  input: MatchplaySheetImageInput
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const canvas = renderMatchplaySheetCanvas(input);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Could not generate sheet image'));
    }, 'image/png');
  });

  const dateSlug = sanitizeFileSegment(input.team.matchInfo.date || '') || 'matchplay';
  const suffix =
    input.mode === 'court' && input.poolName
      ? sanitizeFileSegment(input.poolName.replace(/^Pool\s+/i, 'group-'))
      : input.mode === 'court'
        ? 'court-sheets'
        : 'coach-sheet';
  const filename = `court-captain-${suffix}-${dateSlug}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };

  if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({
        title: input.mode === 'court' ? 'Matchplay Court Sheet' : 'Matchplay Coach Sheet',
        files: [file]
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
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
