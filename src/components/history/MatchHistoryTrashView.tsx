import type { DeletedMatchEntry, UiStyles } from '../../types';
import { getDeletedMatchDaysLeft } from '../../utils/storage';
import { ChevronLeft, RotateCcw, X } from '../Icons';

export interface MatchHistoryTrashViewProps {
  deletedMatches: DeletedMatchEntry[];
  onBack: () => void;
  onRestoreDeletedMatch: (matchId: string) => void;
  onPermanentlyDeleteMatch: (matchId: string) => void;
  onEmptyDeletedMatches: () => void;
  isDarkMode: boolean;
  ui: UiStyles;
  groupCardBg: string;
  rowMetaTone: string;
}

export function MatchHistoryTrashView({
  deletedMatches,
  onBack,
  onRestoreDeletedMatch,
  onPermanentlyDeleteMatch,
  onEmptyDeletedMatches,
  isDarkMode,
  ui,
  groupCardBg,
  rowMetaTone
}: MatchHistoryTrashViewProps) {
  const { dividerClass, btnProps } = ui;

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
        <div className="text-sm font-extrabold truncate">Recently Deleted</div>
        {deletedMatches.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              onEmptyDeletedMatches();
              onBack();
            }}
            className="min-h-[36px] px-1.5 -mr-1.5 text-xs font-bold text-rose-500"
          >
            Empty
          </button>
        ) : (
          <div className="w-12 shrink-0" />
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-4 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))]">
        {deletedMatches.length === 0 ? (
          <div className={`rounded-2xl p-6 text-center text-xs ${groupCardBg} ${rowMetaTone}`}>
            Recently Deleted is empty.
          </div>
        ) : (
          <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${dividerClass}`}>
            {deletedMatches.map((dm) => {
              const daysLeft = getDeletedMatchDaysLeft(dm.deletedAt);
              return (
                <div
                  key={dm.id}
                  className="px-4 py-3 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold truncate">
                      vs {dm.opponent || 'Opponent'}
                    </div>
                    <div className={`text-xs mt-0.5 tabular-nums ${rowMetaTone}`}>
                      {dm.date || 'Match Day'} · {daysLeft}d left
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRestoreDeletedMatch(dm.id)}
                      {...btnProps('secondary', 'sm')}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restore</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onPermanentlyDeleteMatch(dm.id)}
                      aria-label="Delete permanently"
                      {...btnProps('destructive', 'icon')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
