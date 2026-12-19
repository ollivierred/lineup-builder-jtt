import { memo } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { AppTheme, Player, PlayerStats, UiStyles } from '../../types';
import { formatPlayerHistorySummary } from '../../utils/teamHelpers';
import { GripVertical, MessageSquare } from '../Icons';
import type { LineupDragSource } from '../LineupTab';

interface LineupBenchPanelProps {
  sortedSubs: Player[];
  playerStats: Record<string, PlayerStats>;
  isPractice: boolean;
  isLineupLocked: boolean;
  isDraggingFromSlot: boolean;
  isDraggingOverSubs: boolean;
  draggedSubPlayerId: string | null;
  onStartHoldDrag: (
    e: ReactPointerEvent<HTMLElement>,
    source: LineupDragSource,
    playerName: string,
    playerGender: string
  ) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export const LineupBenchPanel = memo(function LineupBenchPanel({
  sortedSubs,
  playerStats,
  isPractice,
  isLineupLocked,
  isDraggingFromSlot,
  isDraggingOverSubs,
  draggedSubPlayerId,
  onStartHoldDrag,
  isDarkMode,
  theme,
  ui
}: LineupBenchPanelProps) {
  const { cardSurface, subtleText, dividerClass, borderLineClass } = ui;

  return (
    <section
      data-drop-subs="true"
      className={`lg:col-span-3 min-w-0 scroll-mt-[calc(4.25rem+env(safe-area-inset-top))] lg:scroll-mt-4 phone-landscape:scroll-mt-4 flex flex-col rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none overflow-hidden transition-all ${cardSurface} ${
        isDarkMode ? 'lg:bg-surface-dark lg:text-white' : 'lg:bg-surface-muted-light lg:text-slate-900'
      }`}
      style={
        isDraggingOverSubs
          ? {
              boxShadow: `inset 0 0 0 2px ${isDarkMode ? theme.accent400 : theme.dark900}`
            }
          : isDraggingFromSlot
            ? {
                boxShadow: `inset 0 0 0 2px ${isDarkMode ? `${theme.accent400}88` : `${theme.dark900}66`}`
              }
            : undefined
      }
    >
      <div
        className={`px-4 lg:px-6 py-3 lg:py-4 border-b flex items-center justify-between gap-2 shrink-0 ${borderLineClass} ${
          isDarkMode ? 'lg:border-white/10' : 'lg:border-slate-200'
        }`}
      >
        <div>
          <h3
            className={`text-xs font-extrabold uppercase tracking-[0.14em] ${subtleText} ${
              isDarkMode ? 'lg:text-slate-400' : 'lg:text-slate-500'
            }`}
          >
            Bench · Subs ({sortedSubs.length})
          </h3>
          <p
            className={`text-xs mt-0.5 ${
              isDarkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {isDraggingFromSlot
              ? 'Drop anywhere here to bench'
              : isLineupLocked
                ? 'Available · Unassigned'
                : 'Hold & drag onto any court'}
          </p>
        </div>
        {isDraggingFromSlot && (
          <span
            className="text-xs font-extrabold shrink-0"
            style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
          >
            Drop here
          </span>
        )}
      </div>

      <div
        className={`flex-1 divide-y ${dividerClass} ${
          sortedSubs.length > 1
            ? 'md:divide-y-0 md:grid md:grid-cols-2 phone-landscape:divide-y-0 phone-landscape:grid phone-landscape:grid-cols-2 lg:block lg:divide-y'
            : ''
        } ${isDarkMode ? 'lg:divide-white/10' : 'lg:divide-slate-200/90'}`}
      >
        {sortedSubs.length === 0 ? (
          <div className={`px-4 lg:px-6 py-6 text-sm font-semibold ${subtleText}`}>
            {isDraggingFromSlot ? 'Drop player here to move to Subs' : 'All available players assigned'}
          </div>
        ) : (
          sortedSubs.map((sub, sIdx) => {
            const sStat = playerStats[sub.id];
            const isSubBeingDragged = draggedSubPlayerId === sub.id;

            return (
              <div
                key={sub.id}
                className={`px-2 lg:px-3 py-1.5 ${
                  sortedSubs.length > 1
                    ? `md:border-b phone-landscape:border-b lg:border-b-0 ${sIdx % 2 === 0 ? 'md:border-r phone-landscape:border-r lg:border-r-0' : ''} ${borderLineClass}`
                    : ''
                }`}
              >
                <div
                  onPointerDown={(e) => {
                    onStartHoldDrag(
                      e,
                      { kind: 'sub', playerId: sub.id },
                      sub.name,
                      sub.gender || ''
                    );
                  }}
                  onContextMenu={(e) => {
                    if (!isLineupLocked) e.preventDefault();
                  }}
                  className={`group px-2.5 py-2.5 rounded-xl flex items-center gap-2 select-none transition-all ${
                    isLineupLocked
                      ? ''
                      : isDarkMode
                        ? 'cursor-grab active:cursor-grabbing hover:bg-white/10'
                        : 'cursor-grab active:cursor-grabbing hover:bg-slate-100 lg:hover:bg-white'
                  }`}
                  style={
                    isSubBeingDragged
                      ? {
                          backgroundColor: 'rgba(251, 191, 36, 0.16)',
                          boxShadow: 'inset 0 0 0 2px #FBBF24'
                        }
                      : undefined
                  }
                >
                  {isLineupLocked ? (
                    <span
                      aria-hidden="true"
                      className={`w-1 self-stretch min-h-[22px] rounded-full shrink-0 ${
                        isDarkMode ? 'bg-slate-600' : 'bg-slate-300'
                      }`}
                    />
                  ) : (
                    <GripVertical
                      className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                        isDarkMode
                          ? 'text-slate-500 group-hover:text-slate-300'
                          : 'text-slate-400 group-hover:text-slate-600'
                      }`}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-x-1.5 min-w-0">
                      <span className="text-[15px] lg:text-sm font-extrabold leading-snug break-words">
                        {sub.name}
                      </span>
                      {sub.gender && (
                        <span className={`text-xs font-bold shrink-0 ${subtleText}`}>
                          {sub.gender}
                        </span>
                      )}
                    </div>
                    {sub.availabilityWindow && sub.availabilityWindow !== 'full' && (
                      <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold text-sky-600 dark:text-sky-300 shrink-0">
                          {sub.availabilityWindow} only
                        </span>
                      </div>
                    )}
                    {!isPractice && (
                      <span className={`block text-xs font-medium tabular-nums mt-0.5 ${subtleText}`}>
                        {formatPlayerHistorySummary(sStat)}
                      </span>
                    )}
                    {sub.rsvpNote && (
                      <span
                        className={`mt-1.5 inline-flex items-start gap-1.5 px-2 py-1 rounded-lg border text-xs font-semibold leading-snug max-w-full ${
                          isDarkMode
                            ? 'bg-amber-500/12 border-amber-400/30 text-amber-100'
                            : 'bg-amber-50 border-amber-200 text-amber-950'
                        }`}
                      >
                        <MessageSquare
                          className={`w-3 h-3 shrink-0 mt-0.5 ${
                            isDarkMode ? 'text-amber-300' : 'text-amber-600'
                          }`}
                        />
                        <span className="break-words">&ldquo;{sub.rsvpNote}&rdquo;</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
});
