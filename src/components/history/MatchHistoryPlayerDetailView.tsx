import type { Dispatch, SetStateAction } from 'react';
import type {
  AppTheme,
  MatchHistoryEntry,
  MatchHistoryPlayerEntry,
  Player,
  PlayerStats,
  UiStyles
} from '../../types';
import { ChevronDown, ChevronLeft } from '../Icons';
import {
  COURT_PRESETS,
  cleanScoreDigits,
  formatSlotScoreText,
  normalizeFormat
} from './matchHistoryHelpers';

export interface InlinePlayerSlotEdit {
  matchId: string;
  entryIndex: number;
  format: 'Doubles' | 'Singles' | 'Mixed';
  court: string;
  ourScore: string;
  oppScore: string;
}

export interface MatchHistoryPlayerDetailViewProps {
  player: Player;
  stats: PlayerStats;
  history: MatchHistoryEntry[];
  inlinePlayerEdit: InlinePlayerSlotEdit | null;
  setInlinePlayerEdit: Dispatch<SetStateAction<InlinePlayerSlotEdit | null>>;
  onSaveInlinePlayerEdit: () => void;
  onBack: () => void;
  isWorkspaceOwner: boolean;
  isViewOnlyMode: boolean;
  canEditHistory: boolean;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
  groupCardBg: string;
  rowInteractive: string;
  rowMetaTone: string;
}

export function MatchHistoryPlayerDetailView({
  player,
  stats,
  history,
  inlinePlayerEdit,
  setInlinePlayerEdit,
  onSaveInlinePlayerEdit,
  onBack,
  isWorkspaceOwner,
  isViewOnlyMode,
  canEditHistory,
  showToast,
  isDarkMode,
  theme,
  ui,
  groupCardBg,
  rowInteractive,
  rowMetaTone
}: MatchHistoryPlayerDetailViewProps) {
  const { inputSurface, dividerClass, btnProps } = ui;

  const playedRows: Array<{
    rowKey: string;
    match: MatchHistoryEntry;
    entryIndex: number;
    entry: MatchHistoryPlayerEntry;
  }> = [];

  history.forEach((match) => {
    (match.entries || []).forEach((entry, entryIndex) => {
      if (entry.playerId === player.id) {
        playedRows.push({
          rowKey: `${match.id}-${entryIndex}`,
          match,
          entryIndex,
          entry
        });
      }
    });
  });

  const formatBreakdownParts = [`${stats.doubles}D`, `${stats.singles}S`];
  if (stats.mixed > 0) formatBreakdownParts.push(`${stats.mixed}Mx`);
  formatBreakdownParts.push(`${stats.timesOut} out`);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div
        className={`px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 border-b ${
          isDarkMode ? 'border-slate-800 bg-slate-900/50' : 'border-slate-200/80 bg-white/70'
        }`}
      >
        <button
          type="button"
          onClick={onBack}
          className={`min-h-[36px] px-1.5 -ml-1.5 inline-flex items-center gap-1 text-xs font-bold transition ${rowMetaTone}`}
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Stats</span>
        </button>
        <div className="text-sm font-extrabold truncate">{player.name}</div>
        <div className="w-12 shrink-0" />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-4 space-y-4 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))]">
        {/* Player Summary Metrics */}
        <div className={`rounded-2xl overflow-hidden grid grid-cols-2 divide-x ${groupCardBg} ${dividerClass}`}>
          <div className="px-4 py-3.5">
            <div
              className="text-2xl font-extrabold leading-tight tabular-nums"
              style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
            >
              {stats.gamesWon}
            </div>
            <div className={`text-xs font-semibold mt-0.5 ${rowMetaTone}`}>Total Games Won</div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-2xl font-extrabold leading-tight tabular-nums">
              {stats.totalPlayed}
            </div>
            <div className={`text-xs font-semibold mt-0.5 tabular-nums ${rowMetaTone}`}>
              {formatBreakdownParts.join(' · ')}
            </div>
          </div>
        </div>

        {/* Player's Played Matches: Opponent · Format · Score */}
        <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${dividerClass}`}>
          {playedRows.length === 0 ? (
            <div className={`p-6 text-center text-xs ${rowMetaTone}`}>
              No matches played yet.
            </div>
          ) : (
            playedRows.map(({ rowKey, match, entryIndex, entry }) => {
              const isEditingThis =
                inlinePlayerEdit?.matchId === match.id &&
                inlinePlayerEdit?.entryIndex === entryIndex;
              const slotScore = formatSlotScoreText(entry.ourScore, entry.oppScore, isDarkMode);
              const formatLabel = entry.court ? entry.court : entry.format || 'Doubles';

              if (isEditingThis && inlinePlayerEdit) {
                const presets = COURT_PRESETS[inlinePlayerEdit.format];
                const selectCourtVal = presets.includes(inlinePlayerEdit.court)
                  ? inlinePlayerEdit.court
                  : '';

                return (
                  <div key={rowKey} className="px-4 py-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-bold truncate">
                        vs {match.opponent || 'Opponent'}
                      </div>
                      <button
                        type="button"
                        onClick={() => setInlinePlayerEdit(null)}
                        className={`text-xs font-bold shrink-0 ${rowMetaTone}`}
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="relative">
                        <select
                          aria-label="Format"
                          value={inlinePlayerEdit.format}
                          onChange={(e) => {
                            const nextFmt = normalizeFormat(e.target.value);
                            setInlinePlayerEdit((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    format: nextFmt,
                                    court: COURT_PRESETS[nextFmt].includes(prev.court)
                                      ? prev.court
                                      : ''
                                  }
                                : null
                            );
                          }}
                          className={`appearance-none h-9 w-full pl-2.5 pr-6 rounded-lg border text-xs font-bold ${inputSurface}`}
                        >
                          <option value="Doubles">Doubles</option>
                          <option value="Singles">Singles</option>
                          <option value="Mixed">Mixed</option>
                        </select>
                        <ChevronDown className="w-3 h-3 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                      </div>

                      <div className="relative">
                        <select
                          aria-label="Lineup position"
                          value={selectCourtVal}
                          onChange={(e) =>
                            setInlinePlayerEdit((prev) =>
                              prev ? { ...prev, court: e.target.value } : null
                            )
                          }
                          className={`appearance-none h-9 w-full pl-2.5 pr-6 rounded-lg border text-xs font-semibold ${inputSurface}`}
                        >
                          <option value="">Any court</option>
                          {presets.map((preset) => (
                            <option key={preset} value={preset}>
                              {preset}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3 h-3 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className={`text-xs font-semibold ${rowMetaTone}`}>Score</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoFocus
                          value={inlinePlayerEdit.ourScore}
                          onChange={(e) =>
                            setInlinePlayerEdit((prev) =>
                              prev ? { ...prev, ourScore: cleanScoreDigits(e.target.value) } : null
                            )
                          }
                          placeholder="Us"
                          aria-label="Games won"
                          className={`w-12 h-9 px-2 rounded-lg border text-center text-sm font-bold tabular-nums ${inputSurface}`}
                        />
                        <span className={`text-xs font-bold ${rowMetaTone}`}>–</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={inlinePlayerEdit.oppScore}
                          onChange={(e) =>
                            setInlinePlayerEdit((prev) =>
                              prev ? { ...prev, oppScore: cleanScoreDigits(e.target.value) } : null
                            )
                          }
                          placeholder="Opp"
                          aria-label="Opponent games"
                          className={`w-12 h-9 px-2 rounded-lg border text-center text-sm font-bold tabular-nums ${inputSurface}`}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={onSaveInlinePlayerEdit}
                        {...btnProps('primary', 'sm')}
                      >
                        Save
                      </button>
                    </div>
                  </div>
                );
              }

              if (!isWorkspaceOwner) {
                return (
                  <div
                    key={rowKey}
                    className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] font-bold truncate">
                        vs {match.opponent || 'Opponent'}
                      </div>
                      <div className={`text-xs mt-0.5 truncate ${rowMetaTone}`}>
                        {formatLabel}
                      </div>
                    </div>

                    <span
                      className={`text-sm font-extrabold tabular-nums shrink-0 ${slotScore.className}`}
                    >
                      {slotScore.label}
                    </span>
                  </div>
                );
              }

              return (
                <button
                  key={rowKey}
                  type="button"
                  onClick={() => {
                    if (isViewOnlyMode) return showToast('View-Only Mode is active');
                    setInlinePlayerEdit({
                      matchId: match.id,
                      entryIndex,
                      format: normalizeFormat(entry.format),
                      court: entry.court || '',
                      ourScore: entry.ourScore || '',
                      oppScore: entry.oppScore || ''
                    });
                  }}
                  className={`w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-left transition ${rowInteractive}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-bold truncate">
                      vs {match.opponent || 'Opponent'}
                    </div>
                    <div className={`text-xs mt-0.5 truncate ${rowMetaTone}`}>
                      {formatLabel}
                    </div>
                  </div>

                  <span
                    className={`text-sm font-extrabold tabular-nums shrink-0 ${slotScore.className}`}
                  >
                    {slotScore.label}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {playedRows.length > 0 && canEditHistory && (
          <p className={`px-1 text-[11px] text-center ${rowMetaTone}`}>
            Tap a match to update {player.name.split(' ')[0]}&rsquo;s format or court score.
          </p>
        )}
      </div>
    </div>
  );
}
