export const COURT_PRESETS: Record<'Doubles' | 'Singles' | 'Mixed', string[]> = {
  Doubles: ['#1 Doubles', '#2 Doubles', '#3 Doubles', '#4 Doubles'],
  Singles: ['#1 Singles', '#2 Singles', '#3 Singles', '#4 Singles'],
  Mixed: ['#1 Mixed', '#2 Mixed']
};

export const ALL_PRESET_COURTS = new Set([
  ...COURT_PRESETS.Doubles,
  ...COURT_PRESETS.Singles,
  ...COURT_PRESETS.Mixed
]);

export function normalizeFormat(raw?: string): 'Doubles' | 'Singles' | 'Mixed' {
  if (raw === 'Singles') return 'Singles';
  if (raw === 'Mixed') return 'Mixed';
  return 'Doubles';
}

export function formatShortTag(fmt: string): string {
  if (fmt === 'Singles') return 'S';
  if (fmt === 'Mixed') return 'Mx';
  return 'D';
}

export function cleanScoreDigits(raw: string): string {
  return String(raw || '').replace(/[^0-9]/g, '').slice(0, 2);
}

export function inferResultFromScore(scoreText: string): '' | 'W' | 'L' | 'T' | null {
  const m = scoreText.trim().match(/^(\d+)\s*[-–]\s*(\d+)$/);
  if (!m) return null;
  const ours = parseInt(m[1], 10);
  const theirs = parseInt(m[2], 10);
  if (ours > theirs) return 'W';
  if (ours < theirs) return 'L';
  return 'T';
}

export function formatResultText(
  result: '' | 'W' | 'L' | 'T',
  scoreSummary: string,
  isDarkMode: boolean
): { label: string; className: string } {
  const scoreSuffix = scoreSummary ? ` ${scoreSummary}` : '';
  if (result === 'W') {
    return {
      label: `W${scoreSuffix}`,
      className: isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
    };
  }
  if (result === 'L') {
    return {
      label: `L${scoreSuffix}`,
      className: isDarkMode ? 'text-rose-400' : 'text-rose-700'
    };
  }
  if (result === 'T') {
    return {
      label: `T${scoreSuffix}`,
      className: isDarkMode ? 'text-amber-400' : 'text-amber-700'
    };
  }
  return {
    label: scoreSummary || 'No score',
    className: isDarkMode ? 'text-slate-400' : 'text-slate-500'
  };
}

export function formatSlotScoreText(
  ourScore: string | undefined,
  oppScore: string | undefined,
  isDarkMode: boolean
): { label: string; className: string; hasScore: boolean } {
  const ours = String(ourScore || '').trim();
  const opp = String(oppScore || '').trim();
  if (!ours && !opp) {
    return {
      label: '—',
      className: isDarkMode ? 'text-slate-500' : 'text-slate-400',
      hasScore: false
    };
  }
  const oNum = parseInt(ours, 10);
  const aNum = parseInt(opp, 10);
  const label = ours && opp ? `${ours}-${opp}` : ours ? `${ours}-0` : `0-${opp}`;
  if (!Number.isNaN(oNum) && !Number.isNaN(aNum)) {
    if (oNum > aNum) {
      return {
        label,
        className: isDarkMode ? 'text-emerald-400' : 'text-emerald-700',
        hasScore: true
      };
    }
    if (oNum < aNum) {
      return {
        label,
        className: isDarkMode ? 'text-rose-400' : 'text-rose-700',
        hasScore: true
      };
    }
    return {
      label,
      className: isDarkMode ? 'text-amber-400' : 'text-amber-700',
      hasScore: true
    };
  }
  return {
    label,
    className: isDarkMode ? 'text-slate-200' : 'text-slate-800',
    hasScore: true
  };
}

export function formatResultLong(result: '' | 'W' | 'L' | 'T'): string {
  if (result === 'W') return 'Win';
  if (result === 'L') return 'Loss';
  if (result === 'T') return 'Tie';
  return 'Unscored';
}
