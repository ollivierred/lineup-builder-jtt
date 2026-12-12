import type { MatchHistoryEntry, MatchHistoryPlayerEntry, UiStyles } from '../../types';
import { ChevronLeft, ChevronRight, Trash } from '../Icons';
import { formatResultLong, formatResultText, formatSlotScoreText } from './matchHistoryHelpers';

export interface MatchHistoryDetailViewProps {
  activeMatch: MatchHistoryEntry;
  entries: MatchHistoryPlayerEntry[];
  playedCount: number;
  entriesByPlayer: Array<{
    playerId: string;
    name: string;
    slots: MatchHistoryPlayerEntry[];
  }>;
  availNotPlayed: string[];
  isConfirmingRemove: boolean;
  onBack: () => void;
  onEditDetails: (match: MatchHistoryEntry) => void;
  onEditLineup: (match: MatchHistoryEntry) => void;
  onRequestRemove: (matchId: string) => void;
  onCancelRemove: () => void;
  onConfirmRemove: (matchId: string) => void;
  isWorkspaceOwner: boolean;
  isDarkMode: boolean;
  ui: UiStyles;
  groupCardBg: string;
  rowInteractive: string;
  rowMetaTone: string;
}

export function MatchHistoryDetailView({
  activeMatch,
  entries,
  playedCount,
  entriesByPlayer,
  availNotPlayed,
  isConfirmingRemove,
  onBack,
  onEditDetails,
  onEditLineup,
  onRequestRemove,
  onCancelRemove,
  onConfirmRemove,
  isWorkspaceOwner,
  isDarkMode,
  ui,
  groupCardBg,
  rowInteractive,
  rowMetaTone
}: MatchHistoryDetailViewProps) {
  const { dividerClass, btnProps } = ui;
  const res = formatResultText(activeMatch.result, activeMatch.scoreSummary, isDarkMode);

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
          <span>Matches</span>
        </button>
        <div className="text-sm font-extrabold truncate">Match Details</div>
        <div className="w-16 shrink-0" />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-4 space-y-4 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))]">
        {/* Summary & Details Action */}
        <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${dividerClass}`}>
          <div className="px-4 py-4 space-y-1">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-base font-extrabold truncate">
                vs {activeMatch.opponent || 'Opponent'}
              </h3>
              <span className={`text-sm font-extrabold tabular-nums shrink-0 ${res.className}`}>
                {res.label}
              </span>
            </div>
            <div className={`text-xs font-medium ${rowMetaTone}`}>
              {activeMatch.date || 'Match Day'} · {activeMatch.homeAway || 'Home'} ·{' '}
              {formatResultLong(activeMatch.result)}
            </div>
          </div>

          {isWorkspaceOwner && (
            <button
              type="button"
              onClick={() => onEditDetails(activeMatch)}
              className={`w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-2 text-left transition ${rowInteractive}`}
            >
              <span className="text-sm font-semibold">Edit Date, Score &amp; Order</span>
              <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
            </button>
          )}
        </div>

        {/* Lineup & Courts */}
        <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${dividerClass}`}>
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-xs font-bold">Lineup &amp; Courts</span>
            <span className={`text-xs font-medium tabular-nums ${rowMetaTone}`}>
              {playedCount} played
              {entries.length !== playedCount ? ` · ${entries.length} slots` : ''}
            </span>
          </div>

          {entriesByPlayer.length === 0 ? (
            <div className={`px-4 py-4 text-xs ${rowMetaTone}`}>
              No players recorded for this match.
            </div>
          ) : (
            entriesByPlayer.map(({ playerId, name, slots }) => (
              <div
                key={playerId}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <span className="text-sm font-semibold truncate">{name}</span>
                <span className={`text-xs font-medium text-right shrink-0 tabular-nums ${rowMetaTone}`}>
                  {slots
                    .map((s) => {
                      const label = s.court || s.format;
                      const score = formatSlotScoreText(s.ourScore, s.oppScore, isDarkMode);
                      return score.hasScore ? `${label} (${score.label})` : label;
                    })
                    .join(' · ')}
                </span>
              </div>
            ))
          )}

          {availNotPlayed.length > 0 && (
            <div className={`px-4 py-3 text-xs leading-relaxed ${rowMetaTone}`}>
              <span className="font-semibold">Sat out (available):</span> {availNotPlayed.join(', ')}
            </div>
          )}

          {isWorkspaceOwner && (
            <button
              type="button"
              onClick={() => onEditLineup(activeMatch)}
              className={`w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-2 text-left transition ${rowInteractive}`}
            >
              <span className="text-sm font-semibold">Edit Lineup &amp; Courts</span>
              <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
            </button>
          )}
        </div>

        {/* Remove Match (Head Coach only) */}
        {isWorkspaceOwner && (
          <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
            {isConfirmingRemove ? (
              <div className="px-4 py-3 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-rose-500">Move match to Recently Deleted?</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={onCancelRemove}
                    {...btnProps('secondary', 'sm')}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => onConfirmRemove(activeMatch.id)}
                    {...btnProps('destructive', 'sm')}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onRequestRemove(activeMatch.id)}
                className={`w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-2.5 text-left transition text-rose-500 ${rowInteractive}`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Trash className="w-4 h-4 shrink-0" />
                  <span className="text-sm font-semibold">Remove Match</span>
                </span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
