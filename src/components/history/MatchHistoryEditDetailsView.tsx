import type { AppTheme, HomeAway, MatchHistoryEntry, UiStyles } from '../../types';
import { ChevronLeft } from '../Icons';
import { MatchDatePicker } from '../MatchDatePicker';
import { inferResultFromScore } from './matchHistoryHelpers';

export interface MatchHistoryEditDetailsViewProps {
  activeMatch: MatchHistoryEntry;
  matchIdx: number;
  totalMatches: number;
  draftDate: string;
  setDraftDate: (val: string) => void;
  draftOpponent: string;
  setDraftOpponent: (val: string) => void;
  draftHomeAway: HomeAway;
  setDraftHomeAway: (val: HomeAway) => void;
  draftScore: string;
  setDraftScore: (val: string) => void;
  draftResult: '' | 'W' | 'L' | 'T';
  setDraftResult: (val: '' | 'W' | 'L' | 'T') => void;
  moveMatch: (matchId: string, delta: -1 | 1) => void;
  onCancel: () => void;
  onSave: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
  groupCardBg: string;
  rowMetaTone: string;
}

export function MatchHistoryEditDetailsView({
  activeMatch,
  matchIdx,
  totalMatches,
  draftDate,
  setDraftDate,
  draftOpponent,
  setDraftOpponent,
  draftHomeAway,
  setDraftHomeAway,
  draftScore,
  setDraftScore,
  draftResult,
  setDraftResult,
  moveMatch,
  onCancel,
  onSave,
  isDarkMode,
  theme,
  ui,
  groupCardBg,
  rowMetaTone
}: MatchHistoryEditDetailsViewProps) {
  const { cardSurface, inputSurface, segmentedTrack, segmentedTabProps, btnProps } = ui;

  return (
    <div className="flex flex-col">
      <div
        className={`sticky top-[calc(3.5rem+env(safe-area-inset-top))] lg:top-0 phone-landscape:top-0 z-20 rounded-t-2xl backdrop-blur-md px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 border-b ${
          isDarkMode ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200/80 bg-white/95'
        }`}
      >
        <button
          type="button"
          onClick={onCancel}
          className={`min-h-[36px] px-1.5 -ml-1.5 inline-flex items-center gap-1 text-xs font-bold transition ${rowMetaTone}`}
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Match</span>
        </button>
        <div className="text-sm font-extrabold truncate">Edit Details</div>
        <div className="w-14 shrink-0" />
      </div>

      <div className="px-3.5 py-4 space-y-4">
        <div className={`rounded-2xl p-4 space-y-3.5 ${groupCardBg}`}>
          <div>
            <label className={`text-xs font-semibold block ${rowMetaTone}`}>Date</label>
            <MatchDatePicker
              value={draftDate}
              onChange={(nextDate) => setDraftDate(nextDate)}
              teamCount={1}
              inputSurface={inputSurface}
              cardSurface={cardSurface}
              isDarkMode={isDarkMode}
              theme={theme}
              btnProps={btnProps}
            />
          </div>

          <div>
            <label
              className={`text-xs font-semibold block mb-1.5 ${rowMetaTone}`}
              htmlFor="mh-opponent-input"
            >
              Opponent
            </label>
            <input
              id="mh-opponent-input"
              type="text"
              value={draftOpponent}
              onChange={(e) => setDraftOpponent(e.target.value)}
              placeholder="Opponent team name"
              className={`h-[42px] w-full px-3 rounded-xl border text-base sm:text-sm font-semibold ${inputSurface}`}
            />
          </div>

          <div>
            <div className={`text-xs font-semibold mb-1.5 ${rowMetaTone}`}>Site</div>
            <div className={`p-1 rounded-xl grid grid-cols-2 gap-1 ${segmentedTrack}`}>
              {(['Home', 'Away'] as const).map((ha) => (
                <button
                  key={ha}
                  type="button"
                  onClick={() => setDraftHomeAway(ha)}
                  {...segmentedTabProps(draftHomeAway === ha, 'py-2 text-xs font-extrabold')}
                >
                  {ha}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              className={`text-xs font-semibold block mb-1.5 ${rowMetaTone}`}
              htmlFor="mh-score-input"
            >
              Score
            </label>
            <input
              id="mh-score-input"
              type="text"
              inputMode="text"
              value={draftScore}
              onChange={(e) => {
                const val = e.target.value;
                setDraftScore(val);
                const inferred = inferResultFromScore(val);
                if (inferred) setDraftResult(inferred);
              }}
              placeholder="e.g. 28-23"
              className={`h-[42px] w-full px-3 rounded-xl border text-base sm:text-sm font-semibold tabular-nums ${inputSurface}`}
            />
          </div>

          <div>
            <div className={`text-xs font-semibold mb-1.5 ${rowMetaTone}`}>Result</div>
            <div className={`p-1 rounded-xl grid grid-cols-4 gap-1 ${segmentedTrack}`}>
              {([
                ['', 'None'],
                ['W', 'Win'],
                ['L', 'Loss'],
                ['T', 'Tie']
              ] as const).map(([val, label]) => (
                <button
                  key={val || 'none'}
                  type="button"
                  onClick={() => setDraftResult(val)}
                  {...segmentedTabProps(draftResult === val, 'py-2 text-xs font-extrabold')}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {totalMatches > 1 && matchIdx >= 0 && (
          <div className={`rounded-2xl p-4 space-y-2.5 ${groupCardBg}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold">Order in History</span>
              <span className={`text-xs font-semibold tabular-nums ${rowMetaTone}`}>
                {matchIdx + 1} of {totalMatches}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={matchIdx <= 0}
                onClick={() => moveMatch(activeMatch.id, -1)}
                {...btnProps('secondary', 'sm', 'w-full disabled:opacity-40')}
              >
                Move Up
              </button>
              <button
                type="button"
                disabled={matchIdx >= totalMatches - 1}
                onClick={() => moveMatch(activeMatch.id, 1)}
                {...btnProps('secondary', 'sm', 'w-full disabled:opacity-40')}
              >
                Move Down
              </button>
            </div>
          </div>
        )}
      </div>

      <div
        className={`px-3.5 pt-2.5 pb-[calc(0.75rem+max(0.75rem,env(safe-area-inset-bottom)))] border-t flex items-center gap-2 shrink-0 ${
          isDarkMode ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200/80 bg-white/95'
        }`}
      >
        <button type="button" onClick={onCancel} {...btnProps('secondary', 'md', 'flex-1')}>
          Cancel
        </button>
        <button type="button" onClick={onSave} {...btnProps('primary', 'md', 'flex-[2]')}>
          Save Details
        </button>
      </div>
    </div>
  );
}
