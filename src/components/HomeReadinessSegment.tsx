import type { AppTheme, Court, Player } from '../types';
import { ChevronDown } from './Icons';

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
  filledSlots: number;
  totalSlots: number;
  showLineupToggle: boolean;
  isLineupOpen: boolean;
  onToggleLineup: () => void;
  onOpenCheckIn: () => void;
  theme: AppTheme;
  surface?: 'dark' | 'light';
}

function MiniTennisBall({
  status,
  accentColor,
  isLight
}: {
  status: 'in' | 'pending' | 'out';
  accentColor: string;
  isLight: boolean;
}) {
  if (status === 'in') {
    return (
      <svg className="w-6 h-6 phone-landscape:w-[18px] phone-landscape:h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <circle
          cx="12"
          cy="12"
          r={isLight ? 9.5 : 10}
          fill={accentColor}
          stroke={isLight ? '#84A90C' : undefined}
          strokeWidth={isLight ? '1.1' : undefined}
        />
        <path
          d="M6.4 5.8C9.2 8.7 9.2 15.3 6.4 18.2M17.6 5.8C14.8 8.7 14.8 15.3 17.6 18.2"
          fill="none"
          stroke="#0B192C"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (status === 'pending') {
    return (
      <svg className="w-6 h-6 phone-landscape:w-[18px] phone-landscape:h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <circle
          cx="12"
          cy="12"
          r="9.25"
          fill={isLight ? 'rgba(217, 119, 6, 0.12)' : 'rgba(251, 191, 36, 0.14)'}
          stroke={isLight ? '#D97706' : '#FBBF24'}
          strokeWidth="1.6"
          strokeDasharray="3 2"
        />
        <text
          x="12"
          y="15.5"
          textAnchor="middle"
          fill={isLight ? '#B45309' : '#FCD34D'}
          fontSize="11"
          fontWeight="800"
          fontFamily="system-ui, sans-serif"
        >
          ?
        </text>
      </svg>
    );
  }

  return (
    <svg className="w-6 h-6 phone-landscape:w-[18px] phone-landscape:h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="9.25"
        fill={isLight ? 'rgba(225, 29, 72, 0.06)' : 'rgba(255,255,255,0.04)'}
        stroke={isLight ? 'rgba(225, 29, 72, 0.45)' : 'rgba(251, 113, 133, 0.45)'}
        strokeWidth="1.4"
      />
      <path
        d="M8.8 8.8L15.2 15.2M15.2 8.8L8.8 15.2"
        stroke={isLight ? 'rgba(225, 29, 72, 0.72)' : 'rgba(251, 113, 133, 0.7)'}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function HomeReadinessSegment({
  players,
  courts,
  inCount,
  pendingCount,
  outCount,
  playableMinPlayers,
  subsCount,
  isShortPlayers,
  isCovered,
  isSplitHourPlayable,
  filledSlots,
  totalSlots,
  showLineupToggle,
  isLineupOpen,
  onToggleLineup,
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
        : `Need ${shortBy} more`;

  const statusSub = isShortPlayers
    ? `Need ${playableMinPlayers} min`
    : isCovered
      ? subsCount > 0
        ? `+${subsCount} ${subsCount === 1 ? 'sub' : 'subs'}`
        : `${inCount} IN`
      : isSplitHourPlayable
        ? '1D + 1S / hr'
        : `${pendingCount} waiting`;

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

  const statusOrder: Record<'in' | 'pending' | 'out', number> = { in: 0, pending: 1, out: 2 };
  const sortedPlayers = [...players].sort(
    (a, b) => (statusOrder[a.status] ?? 1) - (statusOrder[b.status] ?? 1)
  );
  const visiblePlayers = sortedPlayers.slice(0, 12);
  const overflowCount = Math.max(0, sortedPlayers.length - visiblePlayers.length);

  const openSlots = Math.max(0, totalSlots - filledSlots);
  const totalMatches = courts.length;
  const filledMatches = courts.filter((c) => c.slots.length > 0 && c.slots.every(Boolean)).length;
  const doublesCount = courts.filter((c) => c.type !== 'Singles').length;
  const singlesCount = courts.filter((c) => c.type === 'Singles').length;
  const formatBreakdown = [
    doublesCount > 0 ? `${doublesCount}D` : '',
    singlesCount > 0 ? `${singlesCount}S` : ''
  ]
    .filter(Boolean)
    .join(' · ');
  const isLineupComplete = totalMatches > 0 && filledMatches === totalMatches;

  const mutedLabel = isLight ? 'text-slate-500' : 'text-slate-400';
  const dividerBorder = isLight ? 'border-slate-200' : 'border-white/10';
  const lineupCountColor = isLight
    ? isLineupComplete
      ? '#047857'
      : '#B45309'
    : isLineupComplete
      ? theme.accent400
      : '#FCD34D';

  const renderBallRow = () => (
    <div className="flex flex-wrap items-center gap-1.5 phone-landscape:gap-1">
      {visiblePlayers.map((p) => (
        <span
          key={p.id}
          title={`${p.name} — ${p.status === 'in' ? 'IN' : p.status === 'pending' ? 'Pending' : 'OUT'}`}
          className="inline-flex transition-transform group-hover:scale-105"
        >
          <MiniTennisBall status={p.status} accentColor={theme.accent400} isLight={isLight} />
        </span>
      ))}
      {overflowCount > 0 && (
        <span className={`text-[11px] font-bold pl-0.5 tabular-nums ${mutedLabel}`}>
          +{overflowCount}
        </span>
      )}
    </div>
  );

  return (
    <div className={`border-t pt-3.5 phone-landscape:pt-2.5 space-y-3 phone-landscape:space-y-2 ${dividerBorder}`}>
      {/* ROW 1: AVAILABILITY STATUS + FULL-WIDTH BALL RACK */}
      <button
        type="button"
        onClick={onOpenCheckIn}
        aria-label={`Player availability: ${inCount} in, ${pendingCount} pending, ${outCount} out`}
        className="block w-full text-left space-y-2 phone-landscape:space-y-1.5 group"
      >
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className={`text-xs font-black uppercase tracking-wider ${statusTone}`}>
            {statusHeadline}
          </span>
          <span className={`text-xs font-semibold tabular-nums ${mutedLabel}`}>{statusSub}</span>
        </div>
        {renderBallRow()}
      </button>

      {/* ROW 2: LINEUP SUMMARY ON ITS OWN SEPARATE LINE */}
      <div className={`border-t pt-3 phone-landscape:pt-2 ${dividerBorder}`}>
        {showLineupToggle ? (
          <button
            type="button"
            onClick={onToggleLineup}
            aria-expanded={isLineupOpen}
            className="w-full flex items-center justify-between gap-3 text-left transition hover:opacity-90 active:scale-[0.99]"
          >
            <div className="min-w-0 flex items-baseline gap-2">
              <span className={`text-xs font-extrabold uppercase tracking-wider ${mutedLabel}`}>
                Lineup
              </span>
              {formatBreakdown && (
                <span className={`text-xs font-semibold tabular-nums ${mutedLabel}`}>
                  · {formatBreakdown}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0 tabular-nums">
              {!isLineupComplete && openSlots > 0 && (
                <span
                  className={`text-xs font-bold ${isLight ? 'text-amber-700' : 'text-amber-300'}`}
                >
                  {openSlots} open
                </span>
              )}
              <span
                className={`min-h-[30px] px-2.5 py-1 rounded-full border inline-flex items-center gap-1.5 text-xs font-extrabold ${
                  isLight
                    ? 'bg-white border-slate-200 text-slate-800 shadow-2xs'
                    : 'bg-white/10 border-white/10 text-white'
                }`}
              >
                <span>
                  <span style={{ color: lineupCountColor }}>{filledMatches}</span>
                  <span className={mutedLabel}>/{totalMatches}</span>
                </span>
                <span
                  style={isLight ? undefined : { color: theme.accent400 }}
                  className={`inline-flex items-center ${isLight ? 'text-slate-600' : ''}`}
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${isLineupOpen ? 'rotate-180' : ''}`}
                  />
                </span>
              </span>
            </div>
          </button>
        ) : (
          <div className="w-full flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-baseline gap-2">
              <span className={`text-xs font-extrabold uppercase tracking-wider ${mutedLabel}`}>
                Lineup
              </span>
              {formatBreakdown && (
                <span className={`text-xs font-semibold tabular-nums ${mutedLabel}`}>
                  · {formatBreakdown}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0 tabular-nums">
              {!isLineupComplete && openSlots > 0 && (
                <span
                  className={`text-xs font-bold ${isLight ? 'text-amber-700' : 'text-amber-300'}`}
                >
                  {openSlots} open
                </span>
              )}
              <span
                className={`min-h-[28px] px-2.5 py-0.5 rounded-full border inline-flex items-center text-xs font-extrabold ${
                  isLight
                    ? 'bg-slate-50 border-slate-200 text-slate-800'
                    : 'bg-white/10 border-white/10 text-white'
                }`}
              >
                <span style={{ color: lineupCountColor }}>{filledMatches}</span>
                <span className={mutedLabel}>/{totalMatches}</span>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
