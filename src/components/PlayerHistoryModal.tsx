import { useState } from 'react';
import type { AppTheme, PlayerStats, Team, UiStyles } from '../types';
import { getPlayerMatchLog } from '../utils/teamHelpers';
import { useDialogFocus } from '../utils/uiHelpers';
import { ChevronDown, X } from './Icons';

interface PlayerHistoryModalProps {
  activeTeam: Team;
  playerStats: Record<string, PlayerStats>;
  onClose: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function PlayerHistoryModal({
  activeTeam,
  playerStats,
  onClose,
  isDarkMode,
  theme,
  ui
}: PlayerHistoryModalProps) {
  const { cardSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);
  const [expandedPlayerId, setExpandedPlayerId] = useState<string | null>(null);

  const hasAnyMixed = Object.values(playerStats).some((s) => (s?.mixed || 0) > 0);
  const statusOrder: Record<string, number> = { in: 0, pending: 1, out: 2 };
  const visiblePlayers = [...activeTeam.players].sort((a, b) => {
    const sDiff = (statusOrder[a.status] ?? 1) - (statusOrder[b.status] ?? 1);
    if (sDiff !== 0) return sDiff;
    return a.name.localeCompare(b.name);
  });

  const getTodayAssignment = (playerId: string, status: string): string => {
    const labels = activeTeam.courts
      .filter((c) => c.slots.includes(playerId))
      .map((c) => c.label);
    if (labels.length > 0) return labels.join(' · ');
    if (status === 'in') return 'Sub';
    if (status === 'out') return 'OUT';
    return 'Pending';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center phone-landscape:items-center justify-center p-3 pb-[calc(0.75rem+max(1.25rem,env(safe-area-inset-bottom)))] sm:pb-3 phone-landscape:pb-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-history-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`w-full max-w-lg phone-landscape:max-w-xl rounded-3xl phone-landscape:rounded-2xl border shadow-2xl p-4 sm:p-5 space-y-3.5 max-h-[min(84vh,calc(100dvh-1.5rem))] flex flex-col outline-none ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id="player-history-title" className="text-base font-black truncate">
              Player Match History
            </h2>
            <p className={`text-xs mt-0.5 tabular-nums ${subtleText}`}>
              {activeTeam.name} · {activeTeam.history.length}{' '}
              {activeTeam.history.length === 1 ? 'logged match' : 'logged matches'}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close player history" {...btnProps('secondary', 'icon')}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`flex items-center justify-between gap-2 pb-1.5 border-b text-xs font-extrabold uppercase tracking-wider tabular-nums ${borderLineClass} ${subtleText}`}>
          <span className="pl-1">Player</span>
          <div className="flex items-center gap-3 pr-7">
            <span className="w-7 text-right">Dbl</span>
            <span className="w-7 text-right">Sgl</span>
            {hasAnyMixed && <span className="w-7 text-right">Mix</span>}
            <span className="w-7 text-right">Out</span>
          </div>
        </div>

        <div className={`overflow-y-auto divide-y flex-1 -mx-1 px-1 ${dividerClass}`}>
          {visiblePlayers.length === 0 ? (
            <p className={`py-8 text-center text-sm ${subtleText}`}>No players on roster.</p>
          ) : (
            visiblePlayers.map((p) => {
              const st = playerStats[p.id] || { totalPlayed: 0, singles: 0, doubles: 0, mixed: 0, timesOut: 0 };
              const isExpanded = expandedPlayerId === p.id;
              const matchLog = isExpanded ? getPlayerMatchLog(activeTeam, p.id) : [];
              const todayLabel = getTodayAssignment(p.id, p.status);

              return (
                <div key={p.id} className="py-1">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedPlayerId(isExpanded ? null : p.id)}
                    className={`w-full py-2.5 px-2 rounded-xl flex items-center justify-between gap-2 text-left transition ${
                      isDarkMode ? 'hover:bg-slate-800/70' : 'hover:bg-slate-100/80'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <span className="text-[15px] font-extrabold leading-snug truncate">{p.name}</span>
                        {p.gender && <span className={`text-xs font-bold shrink-0 ${subtleText}`}>{p.gender}</span>}
                      </div>
                      <div className={`text-xs font-semibold truncate mt-0.5 ${subtleText}`}>
                        Today: {todayLabel}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <span className="w-7 text-right text-sm font-black">{st.doubles}</span>
                      <span
                        className="w-7 text-right text-sm font-black"
                        style={
                          st.singles === 0 && st.doubles > 0
                            ? { color: isDarkMode ? theme.accent400 : '#0F766E' }
                            : undefined
                        }
                      >
                        {st.singles}
                      </span>
                      {hasAnyMixed && <span className="w-7 text-right text-sm font-bold">{st.mixed}</span>}
                      <span className={`w-7 text-right text-sm font-semibold ${subtleText}`}>{st.timesOut}</span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 transition-transform duration-150 ${subtleText} ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {isExpanded && (
                    <div className={`mx-2 mb-2 mt-1 px-3 py-1.5 rounded-xl border space-y-1.5 ${isDarkMode ? 'bg-slate-900/50 border-slate-800' : 'bg-slate-50/80 border-slate-200/80'}`}>
                      {matchLog.length === 0 ? (
                        <p className={`py-1.5 text-xs font-medium ${subtleText}`}>
                          No logged matches yet — log matches on Scorecard to build history.
                        </p>
                      ) : (
                        matchLog.map((item) => {
                          const playedText = item.formats.length > 0 ? item.formats.join(' + ') : 'Sat Out';
                          const isOut = item.formats.length === 0;
                          const resultColor =
                            item.result === 'W'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : item.result === 'L'
                                ? 'text-rose-500 dark:text-rose-400'
                                : subtleText;

                          return (
                            <div
                              key={item.matchId}
                              className="py-1 flex items-baseline justify-between gap-2 text-xs tabular-nums"
                            >
                              <div className="min-w-0 truncate">
                                <span className="font-bold">{item.date}</span>
                                <span className={subtleText}> · vs {item.opponent}</span>
                              </div>
                              <div className="flex items-baseline gap-2 shrink-0">
                                <span className={isOut ? `font-medium ${subtleText}` : 'font-extrabold'}>
                                  {playedText}
                                </span>
                                {item.result && <span className={`font-black ${resultColor}`}>{item.result}</span>}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
