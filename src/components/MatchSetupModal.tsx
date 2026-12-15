import { useEffect, useState } from 'react';
import type { AppTheme, Team, UiStyles } from '../types';
import {
  MAX_TEAM_COURTS,
  buildSuggestedPracticeSetup,
  getCourtSetupCounts,
  isTeamInPracticeMode,
  type CourtSetupConfig
} from '../utils/teamHelpers';
import { Sparkles, X } from './Icons';

interface MatchSetupModalProps {
  activeTeam: Team;
  inCount: number;
  onApply: (config: CourtSetupConfig, options?: { autoFillAfter?: boolean }) => void;
  onClose: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function MatchSetupModal({
  activeTeam,
  inCount,
  onApply,
  onClose,
  isDarkMode,
  theme,
  ui
}: MatchSetupModalProps) {
  const { cardSurface, mutedSurface, subtleText, borderLineClass, btnProps } = ui;
  const isPractice = isTeamInPracticeMode(activeTeam);
  const m = activeTeam.matchInfo;

  const [draft, setDraft] = useState<CourtSetupConfig>(() => getCourtSetupCounts(activeTeam.courts));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const totalMatches =
    draft.firstHrDoubles + draft.firstHrSingles + draft.secondHrDoubles + draft.secondHrSingles;
  const doublesPlayers = isPractice ? 4 : 2;
  const singlesPlayers = isPractice ? 2 : 1;
  const firstHrSpots = draft.firstHrDoubles * doublesPlayers + draft.firstHrSingles * singlesPlayers;
  const secondHrSpots =
    draft.secondHrDoubles * doublesPlayers + draft.secondHrSingles * singlesPlayers;
  const canIncrement = totalMatches < MAX_TEAM_COURTS;

  const updateField = (field: keyof CourtSetupConfig, delta: -1 | 1) => {
    setDraft((prev) => {
      const currentTotal =
        prev.firstHrDoubles + prev.firstHrSingles + prev.secondHrDoubles + prev.secondHrSingles;
      const nextVal = prev[field] + delta;
      if (nextVal < 0) return prev;
      if (delta > 0 && currentTotal >= MAX_TEAM_COURTS) return prev;
      return { ...prev, [field]: nextVal };
    });
  };

  const applyPreset = (next: CourtSetupConfig) => {
    setDraft(next);
  };

  const formatWaveSummary = (doubles: number, singles: number) => {
    const parts: string[] = [];
    if (doubles > 0) parts.push(`${doubles}D`);
    if (singles > 0) parts.push(`${singles}S`);
    return parts.join('+') || '0';
  };

  const formatSpotsMeta = (spots: number) => {
    const base = `${spots} ${spots === 1 ? 'spot' : 'spots'}`;
    if (inCount <= 0) return base;
    if (spots === inCount) return `${base} · All IN`;
    if (spots < inCount) {
      const subs = inCount - spots;
      return `${base} · ${subs} ${subs === 1 ? 'sub' : 'subs'}`;
    }
    return `${base} · ${spots - inCount} open`;
  };

  const suggestedDoubles =
    inCount >= (isPractice ? 4 : 2)
      ? buildSuggestedPracticeSetup(inCount, 'doubles', isPractice)
      : null;
  const suggestedMixed =
    inCount >= (isPractice ? 4 : 2)
      ? buildSuggestedPracticeSetup(inCount, 'mixed', isPractice)
      : null;

  const stepperBtnClass = `min-w-[44px] min-h-[44px] rounded-xl border text-lg font-black inline-flex items-center justify-center transition active:scale-95 disabled:opacity-35 disabled:pointer-events-none ${
    isDarkMode
      ? 'bg-slate-900 border-slate-700 text-white hover:bg-slate-800'
      : 'bg-white border-slate-300 text-slate-900 hover:bg-slate-50'
  }`;

  const renderWaveCard = (
    title: string,
    timeLabel: string,
    spots: number,
    doublesKey: 'firstHrDoubles' | 'secondHrDoubles',
    singlesKey: 'firstHrSingles' | 'secondHrSingles'
  ) => (
    <div className={`rounded-2xl border p-3.5 space-y-3 ${mutedSurface}`}>
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-black tracking-tight">{title}</div>
          {timeLabel && <div className={`text-xs font-semibold ${subtleText}`}>{timeLabel}</div>}
        </div>
        <div
          className={`text-xs font-bold tabular-nums shrink-0 ${
            inCount > 0 && spots === inCount
              ? isDarkMode
                ? 'text-emerald-400'
                : 'text-emerald-700'
              : subtleText
          }`}
        >
          {formatSpotsMeta(spots)}
        </div>
      </div>

      <div className={`divide-y ${isDarkMode ? 'divide-slate-800' : 'divide-slate-200/80'}`}>
        <div className="py-2 first:pt-0 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-extrabold">Doubles</div>
            <div className={`text-xs ${subtleText}`}>
              {isPractice ? '4 players per court (2 vs 2)' : '2 players per match'}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => updateField(doublesKey, -1)}
              disabled={draft[doublesKey] <= 0}
              aria-label={`Decrease ${title} Doubles`}
              className={stepperBtnClass}
            >
              −
            </button>
            <span className="w-8 text-center text-base font-black tabular-nums">
              {draft[doublesKey]}
            </span>
            <button
              type="button"
              onClick={() => updateField(doublesKey, 1)}
              disabled={!canIncrement}
              aria-label={`Increase ${title} Doubles`}
              className={stepperBtnClass}
            >
              +
            </button>
          </div>
        </div>

        <div className="pt-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-extrabold">Singles</div>
            <div className={`text-xs ${subtleText}`}>
              {isPractice ? '2 players per court (1 vs 1)' : '1 player per match'}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => updateField(singlesKey, -1)}
              disabled={draft[singlesKey] <= 0}
              aria-label={`Decrease ${title} Singles`}
              className={stepperBtnClass}
            >
              −
            </button>
            <span className="w-8 text-center text-base font-black tabular-nums">
              {draft[singlesKey]}
            </span>
            <button
              type="button"
              onClick={() => updateField(singlesKey, 1)}
              disabled={!canIncrement}
              aria-label={`Increase ${title} Singles`}
              className={stepperBtnClass}
            >
              +
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Program Matches"
        className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${borderLineClass}`}>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black tracking-tight">Program Matches</h2>
            <p className={`text-xs font-semibold mt-0.5 tabular-nums ${subtleText}`}>
              {inCount} {inCount === 1 ? 'player' : 'players'} IN · {totalMatches} / {MAX_TEAM_COURTS} matches
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close match setup"
            className={`min-w-[40px] min-h-[40px] rounded-full inline-flex items-center justify-center transition ${
              isDarkMode ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-100 text-slate-600'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 space-y-4">
          {/* Quick Presets */}
          <div className="space-y-1.5">
            <div className={`text-xs font-bold ${subtleText}`}>Quick setups</div>
            <div className="flex flex-wrap gap-1.5">
              {suggestedDoubles && (
                <button
                  type="button"
                  onClick={() => applyPreset(suggestedDoubles)}
                  {...btnProps('secondary', 'sm', 'whitespace-nowrap')}
                >
                  Fit {inCount} IN · Doubles (
                  {formatWaveSummary(
                    suggestedDoubles.firstHrDoubles,
                    suggestedDoubles.firstHrSingles
                  )}{' '}
                  /{' '}
                  {formatWaveSummary(
                    suggestedDoubles.secondHrDoubles,
                    suggestedDoubles.secondHrSingles
                  )}
                  )
                </button>
              )}
              {suggestedMixed && (
                <button
                  type="button"
                  onClick={() => applyPreset(suggestedMixed)}
                  {...btnProps('secondary', 'sm', 'whitespace-nowrap')}
                >
                  Fit {inCount} IN ·{' '}
                  {formatWaveSummary(suggestedMixed.firstHrDoubles, suggestedMixed.firstHrSingles)}{' '}
                  /{' '}
                  {formatWaveSummary(suggestedMixed.secondHrDoubles, suggestedMixed.secondHrSingles)}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  applyPreset({
                    firstHrDoubles: 2,
                    firstHrSingles: 0,
                    secondHrDoubles: 0,
                    secondHrSingles: 2
                  })
                }
                {...btnProps('secondary', 'sm', 'whitespace-nowrap')}
              >
                Standard 4 (2D / 2S)
              </button>
            </div>
          </div>

          {renderWaveCard(
            '1st Hour',
            m.doublesTime?.trim() || '',
            firstHrSpots,
            'firstHrDoubles',
            'firstHrSingles'
          )}

          {renderWaveCard(
            '2nd Hour',
            m.singlesTime?.trim() || '',
            secondHrSpots,
            'secondHrDoubles',
            'secondHrSingles'
          )}

          <p className={`text-xs leading-relaxed ${subtleText}`}>
            {isPractice
              ? `Practice courts pair both sides head-to-head (4 per Doubles, 2 per Singles). Kept matches keep their players & scores.`
              : `Existing player assignments and scores on kept matches stay intact. Up to ${MAX_TEAM_COURTS} total matches sync across devices.`}
          </p>
        </div>

        {/* Sticky Footer */}
        <div
          className={`px-5 pt-3 pb-[calc(0.9rem+env(safe-area-inset-bottom))] sm:pb-4 border-t flex flex-wrap items-center justify-end gap-2 shrink-0 ${borderLineClass}`}
        >
          <button
            type="button"
            disabled={totalMatches === 0}
            onClick={() => {
              onApply(draft, { autoFillAfter: false });
              onClose();
            }}
            {...btnProps('secondary', 'md', 'flex-1 sm:flex-none whitespace-nowrap disabled:opacity-45')}
          >
            Save Matches
          </button>
          <button
            type="button"
            disabled={totalMatches === 0}
            onClick={() => {
              onApply(draft, { autoFillAfter: true });
              onClose();
            }}
            {...btnProps('primary', 'md', 'flex-1 sm:flex-none whitespace-nowrap disabled:opacity-45')}
            style={
              totalMatches > 0
                ? isDarkMode
                  ? { backgroundColor: theme.accent400, color: theme.accentText }
                  : { backgroundColor: theme.dark900, color: theme.accent400 }
                : undefined
            }
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{isPractice ? 'Save & Mix Pairings' : 'Save & Auto-Fill'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
