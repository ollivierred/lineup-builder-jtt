import type { AppTheme, Court, Player } from '../types';
import { ChevronRight } from './Icons';

interface HomeReadinessSegmentProps {
  players: Player[];
  courts: Court[];
  inCount: number;
  pendingCount: number;
  outCount: number;
  playableMinPlayers: number;
  subsCount: number;
  isShortPlayers: boolean;
  isCovered: boolean;
  isSplitHourPlayable: boolean;
  onOpenCheckIn: () => void;
  theme: AppTheme;
  surface?: 'dark' | 'light';
}

export function HomeReadinessSegment({
  players,
  courts,
  inCount,
  pendingCount,
  outCount,
  playableMinPlayers,
  isShortPlayers,
  isCovered,
  isSplitHourPlayable,
  onOpenCheckIn,
  theme,
  surface = 'dark'
}: HomeReadinessSegmentProps) {
  const isLight = surface === 'light';
  const shortBy = Math.max(0, playableMinPlayers - inCount);
  const statusHeadline = isShortPlayers
    ? `Short ${shortBy}`
    : isCovered
      ? 'Ready'
      : isSplitHourPlayable
        ? 'Split Hr'
        : '';

  const statusNote = isSplitHourPlayable && !isCovered ? '1D + 1S / hr' : '';

  const statusTone = isLight
    ? isShortPlayers
      ? 'text-rose-600'
      : isCovered
        ? 'text-emerald-700'
        : 'text-amber-700'
    : isShortPlayers
      ? 'text-rose-300'
      : isCovered
        ? 'text-emerald-300'
        : 'text-amber-300';

  const assignedPlayerIds = new Set<string>();
  for (const c of courts) {
    if (c.isDefaulted) continue;
    for (const pid of c.slots) {
      if (pid) assignedPlayerIds.add(pid);
    }
  }

  const playingCount = players.filter((p) => p.status === 'in' && assignedPlayerIds.has(p.id)).length;
  const hasLineupAssigned = playingCount > 0;
  const primaryInCount = hasLineupAssigned ? playingCount : inCount;
  const benchInCount = hasLineupAssigned ? Math.max(0, inCount - playingCount) : 0;
  const totalRoster = Math.max(1, players.length);

  const primaryLegendText = isLight ? 'text-slate-900' : 'text-white';
  const mutedLabel = isLight ? 'text-slate-600' : 'text-slate-300';
  const dividerBorder = isLight ? 'border-slate-200' : 'border-white/10';

  const segments = [
    {
      key: 'playing',
      count: primaryInCount,
      label: hasLineupAssigned ? 'Playing' : 'In',
      color: isLight ? '#65A30D' : theme.accent400
    },
    {
      key: 'subs',
      count: benchInCount,
      label: benchInCount === 1 ? 'Sub' : 'Subs',
      color: isLight ? 'rgba(101, 163, 13, 0.42)' : 'rgba(196, 230, 45, 0.48)'
    },
    {
      key: 'pending',
      count: pendingCount,
      label: 'Pending',
      color: isLight ? '#D97706' : '#FBBF24'
    },
    {
      key: 'out',
      count: outCount,
      label: 'Out',
      color: isLight ? 'rgba(225, 29, 72, 0.58)' : 'rgba(251, 113, 133, 0.65)'
    }
  ];
  const nonZero = segments.filter((s) => s.count > 0);

  return (
    <div className={`border-t pt-3 phone-landscape:pt-2 ${dividerBorder}`}>
      <button
        type="button"
        onClick={onOpenCheckIn}
        className={`block w-full text-left space-y-2.5 phone-landscape:space-y-2 group rounded-xl -mx-2 px-2 py-1.5 transition active:scale-[0.99] ${
          isLight ? 'hover:bg-slate-100/80 active:bg-slate-100' : 'hover:bg-white/5 active:bg-white/10'
        }`}
      >
        <span className="sr-only">Open Check-In — </span>
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 flex-1 min-w-0">
            {(statusHeadline || statusNote) && (
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                {statusHeadline && (
                  <span className={`text-sm font-black uppercase tracking-wider ${statusTone}`}>
                    {statusHeadline}
                  </span>
                )}
                {statusNote && (
                  <span className={`text-sm font-semibold tabular-nums ${mutedLabel}`}>
                    {statusNote}
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
              {nonZero.length > 0 ? (
                nonZero.map((seg) => (
                  <span
                    key={seg.key}
                    className="inline-flex items-center gap-1.5 text-sm font-bold tabular-nums leading-tight"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className={primaryLegendText}>{seg.count}</span>
                    <span className={`font-semibold ${mutedLabel}`}>{seg.label}</span>
                  </span>
                ))
              ) : (
                <span className={`text-sm font-semibold tabular-nums ${mutedLabel}`}>
                  0 Players
                </span>
              )}
            </div>
          </div>

          <ChevronRight
            className={`w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${mutedLabel}`}
          />
        </div>

        <div
          className={`h-3 w-full rounded-full overflow-hidden flex gap-0.5 ${
            isLight ? 'bg-slate-200/80' : 'bg-white/10'
          }`}
        >
          {nonZero.map((seg) => (
            <div
              key={seg.key}
              style={{
                width: `${(seg.count / totalRoster) * 100}%`,
                backgroundColor: seg.color
              }}
              className="h-full first:rounded-l-full last:rounded-r-full transition-all"
            />
          ))}
        </div>
      </button>
    </div>
  );
}
