import { useState } from 'react';
import type {
  AppTheme,
  HomeAway,
  MatchHistoryEntry,
  MatchHistoryPlayerEntry,
  Player,
  UiStyles
} from '../../types';
import { useDialogFocus } from '../../utils/uiHelpers';
import { X } from '../Icons';
import { MatchDatePicker } from '../MatchDatePicker';

export interface EditMatchModalProps {
  mode?: 'edit' | 'add';
  teamName?: string;
  hasExistingHistory?: boolean;
  match: MatchHistoryEntry;
  players: Player[];
  onSave: (updated: MatchHistoryEntry, position?: 'top' | 'bottom') => void;
  onClose: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function EditMatchModal({
  mode = 'edit',
  teamName,
  hasExistingHistory = false,
  match,
  players,
  onSave,
  onClose,
  isDarkMode,
  theme,
  ui
}: EditMatchModalProps) {
  const { cardSurface, mutedSurface, inputSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;
  const isAddMode = mode === 'add';

  const [opponent, setOpponent] = useState(match.opponent || '');
  const [date, setDate] = useState(match.date || '');
  const [homeAway, setHomeAway] = useState<HomeAway>(match.homeAway === 'Away' ? 'Away' : 'Home');
  const [scoreSummary, setScoreSummary] = useState(match.scoreSummary || '');
  const [result, setResult] = useState<'' | 'W' | 'L' | 'T'>(match.result || '');
  const [insertPosition, setInsertPosition] = useState<'top' | 'bottom'>('bottom');
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const rosterIds = new Set(players.map((p) => p.id));
  const preservedExternalEntries = (match.entries || []).filter((e) => !rosterIds.has(e.playerId));

  const [playerFormats, setPlayerFormats] = useState<Record<string, Set<'Doubles' | 'Singles' | 'Mixed'>>>(() => {
    const initial: Record<string, Set<'Doubles' | 'Singles' | 'Mixed'>> = {};
    players.forEach((p) => {
      initial[p.id] = new Set();
    });
    (match.entries || []).forEach((e) => {
      if (!initial[e.playerId]) return;
      const fmt: 'Doubles' | 'Singles' | 'Mixed' =
        e.format === 'Singles' ? 'Singles' : e.format === 'Mixed' ? 'Mixed' : 'Doubles';
      initial[e.playerId].add(fmt);
    });
    return initial;
  });
  const [hasFormatEdits, setHasFormatEdits] = useState(false);

  const isDirty =
    opponent !== (match.opponent || '') ||
    date !== (match.date || '') ||
    homeAway !== (match.homeAway === 'Away' ? 'Away' : 'Home') ||
    scoreSummary !== (match.scoreSummary || '') ||
    result !== (match.result || '') ||
    hasFormatEdits;

  const requestClose = () => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  const dialogRef = useDialogFocus(requestClose);

  const handleScoreChange = (val: string) => {
    setScoreSummary(val);
    const trimmed = val.trim();
    const scoreMatch = trimmed.match(/^(\d+)\s*[-–:]\s*(\d+)$/);
    if (scoreMatch) {
      const ours = parseInt(scoreMatch[1], 10);
      const theirs = parseInt(scoreMatch[2], 10);
      setResult(ours > theirs ? 'W' : ours < theirs ? 'L' : 'T');
    } else if (!trimmed) {
      setResult('');
    }
  };

  const toggleFormat = (playerId: string, fmt: 'Doubles' | 'Singles' | 'Mixed') => {
    setHasFormatEdits(true);
    setPlayerFormats((prev) => {
      const nextSet = new Set(prev[playerId] || []);
      if (nextSet.has(fmt)) nextSet.delete(fmt);
      else nextSet.add(fmt);
      return { ...prev, [playerId]: nextSet };
    });
  };

  const handleSave = () => {
    const existingByKey = new Map<string, MatchHistoryPlayerEntry>();
    (match.entries || []).forEach((e) => {
      const k = `${e.playerId}::${e.format || 'Doubles'}`;
      if (!existingByKey.has(k)) existingByKey.set(k, e);
    });
    const updatedEntries: MatchHistoryPlayerEntry[] = [...preservedExternalEntries];
    players.forEach((p) => {
      const formats = playerFormats[p.id];
      if (!formats) return;
      (['Doubles', 'Singles', 'Mixed'] as const).forEach((fmt) => {
        if (formats.has(fmt)) {
          const prev = existingByKey.get(`${p.id}::${fmt}`);
          updatedEntries.push({
            playerId: p.id,
            format: fmt,
            ...(prev?.court ? { court: prev.court } : {}),
            ...(prev?.ourScore ? { ourScore: prev.ourScore } : {}),
            ...(prev?.oppScore ? { oppScore: prev.oppScore } : {})
          });
        }
      });
    });

    onSave(
      {
        ...match,
        opponent: opponent.trim() || 'Opponent',
        date: date.trim() || 'Match Day',
        homeAway,
        result,
        scoreSummary: scoreSummary.trim(),
        entries: updatedEntries
      },
      isAddMode ? insertPosition : undefined
    );
    onClose();
  };

  const resultOptions: Array<{ value: '' | 'W' | 'L' | 'T'; label: string }> = [
    { value: '', label: '—' },
    { value: 'W', label: 'W' },
    { value: 'L', label: 'L' },
    { value: 'T', label: 'T' }
  ];

  const formatButtons: Array<{ fmt: 'Doubles' | 'Singles' | 'Mixed'; short: string }> = [
    { fmt: 'Doubles', short: 'D' },
    { fmt: 'Singles', short: 'S' },
    { fmt: 'Mixed', short: 'Mx' }
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center sm:p-4 phone-landscape:p-2"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-match-modal-title"
    >
      <div aria-hidden="true" className="fixed inset-0 hidden sm:block" onClick={requestClose} />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`relative z-10 w-full h-[100dvh] sm:h-auto sm:max-h-[min(85vh,calc(100dvh-1.5rem))] phone-landscape:h-[calc(100dvh-1rem)] sm:max-w-md phone-landscape:max-w-xl sm:rounded-3xl phone-landscape:rounded-2xl border shadow-2xl flex flex-col overflow-hidden outline-none ${cardSurface}`}
      >
        <div className={`px-4 py-3.5 border-b flex items-center justify-between gap-2 shrink-0 ${borderLineClass}`}>
          <div className="min-w-0">
            <h2 id="edit-match-modal-title" className="text-base font-extrabold truncate">
              {isAddMode ? 'Add Past Match' : 'Edit Logged Match'}
            </h2>
            {isAddMode && teamName && (
              <p className={`text-xs truncate ${subtleText}`}>{teamName}</p>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={isAddMode ? 'Close add past match' : 'Close edit match'}
            {...btnProps('secondary', 'icon')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {confirmDiscard && (
          <div
            role="alert"
            className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 text-xs font-bold shrink-0 ${
              isDarkMode
                ? 'bg-amber-500/15 border-amber-400/30 text-amber-100'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <span>Discard unsaved match edits?</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="min-h-[36px] px-2.5 rounded-lg border border-current/25 font-extrabold"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[36px] px-2.5 rounded-lg bg-rose-600 text-white font-extrabold"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        <div className="p-4 flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="block min-w-0">
              <span className={`block text-xs font-bold uppercase tracking-wide ${subtleText}`}>Date</span>
              <MatchDatePicker
                value={date}
                onChange={(nextDate) => setDate(nextDate)}
                teamCount={1}
                inputSurface={inputSurface}
                cardSurface={cardSurface}
                isDarkMode={isDarkMode}
                theme={theme}
                btnProps={btnProps}
              />
            </div>
            <label className="block min-w-0">
              <span className={`block text-xs font-bold uppercase tracking-wide ${subtleText}`}>Opponent</span>
              <input
                type="text"
                value={opponent}
                onChange={(e) => setOpponent(e.target.value)}
                placeholder="Opponent"
                className={`mt-1.5 h-[42px] w-full rounded-xl border px-3 text-base sm:text-sm font-semibold ${inputSurface}`}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="block min-w-0">
              <span className={`block text-xs font-bold uppercase tracking-wide ${subtleText}`}>Home / Away</span>
              <div
                role="group"
                aria-label="Home or Away"
                className={`mt-1.5 h-[42px] grid grid-cols-2 p-1 rounded-xl border ${
                  isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-slate-100 border-slate-200'
                }`}
              >
                {(['Home', 'Away'] as const).map((opt) => {
                  const active = homeAway === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setHomeAway(opt)}
                      className={`h-full rounded-lg text-sm flex items-center justify-center transition ${
                        active
                          ? 'font-extrabold shadow-sm'
                          : isDarkMode
                            ? 'font-semibold text-slate-400 hover:text-slate-200'
                            : 'font-semibold text-slate-500 hover:text-slate-700'
                      }`}
                      style={
                        active
                          ? isDarkMode
                            ? { backgroundColor: theme.accent400, color: theme.accentText }
                            : { backgroundColor: theme.dark900, color: theme.accent400 }
                          : undefined
                      }
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block min-w-0">
              <span className={`block text-xs font-bold uppercase tracking-wide ${subtleText}`}>Score</span>
              <input
                type="text"
                value={scoreSummary}
                onChange={(e) => handleScoreChange(e.target.value)}
                placeholder="e.g. 28-23"
                className={`mt-1.5 h-[42px] w-full rounded-xl border px-3 text-base sm:text-sm font-semibold ${inputSurface}`}
              />
            </label>
          </div>

          <div>
            <span className={`block text-xs font-bold uppercase tracking-wide ${subtleText}`}>Result</span>
            <div
              role="group"
              aria-label="Match result"
              className={`mt-1.5 grid grid-cols-4 p-1 rounded-xl border gap-1 ${
                isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-slate-100 border-slate-200'
              }`}
            >
              {resultOptions.map(({ value, label }) => {
                const active = result === value;
                const activeClass =
                  value === 'W'
                    ? 'bg-emerald-500 text-white'
                    : value === 'L'
                      ? 'bg-rose-500 text-white'
                      : value === 'T'
                        ? 'bg-slate-600 text-white'
                        : isDarkMode
                          ? 'bg-slate-700 text-white'
                          : 'bg-white text-slate-900 shadow-sm';
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setResult(value)}
                    className={`py-2 rounded-lg text-xs font-extrabold transition ${
                      active ? `${activeClass} shadow-sm` : subtleText
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {isAddMode && hasExistingHistory && (
            <div>
              <span className={`block text-xs font-bold uppercase tracking-wide ${subtleText}`}>
                Place in Match Log
              </span>
              <div
                role="group"
                aria-label="Place in Match Log"
                className={`mt-1.5 grid grid-cols-2 p-1 rounded-xl border gap-1 ${
                  isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-slate-100 border-slate-200'
                }`}
              >
                {([
                  ['bottom', 'Bottom (Older)'],
                  ['top', 'Top (Newest)']
                ] as const).map(([pos, label]) => {
                  const active = insertPosition === pos;
                  return (
                    <button
                      key={pos}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setInsertPosition(pos)}
                      className={`py-2 rounded-lg text-xs transition ${
                        active
                          ? 'font-extrabold shadow-sm'
                          : isDarkMode
                            ? 'font-semibold text-slate-400 hover:text-slate-200'
                            : 'font-semibold text-slate-500 hover:text-slate-700'
                      }`}
                      style={
                        active
                          ? isDarkMode
                            ? { backgroundColor: theme.accent400, color: theme.accentText }
                            : { backgroundColor: theme.dark900, color: theme.accent400 }
                          : undefined
                      }
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div>
              <div className={`text-xs font-bold uppercase tracking-wide ${subtleText}`}>Players Who Played</div>
              <p className={`text-xs mt-0.5 ${subtleText}`}>
                Tap D (Doubles), S (Singles), or Mx (Mixed) — updates Season Roster Summary
              </p>
            </div>
            <div className={`rounded-2xl border divide-y ${borderLineClass} ${dividerClass}`}>
              {players.length === 0 ? (
                <div className={`p-4 text-center text-xs ${subtleText}`}>No players on roster.</div>
              ) : (
                players.map((p) => {
                  const activeSet = playerFormats[p.id] || new Set();
                  return (
                    <div key={p.id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-sm font-bold truncate">{p.name}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {formatButtons.map(({ fmt, short }) => {
                          const isOn = activeSet.has(fmt);
                          return (
                            <button
                              key={fmt}
                              type="button"
                              aria-label={`${p.name} played ${fmt}`}
                              aria-pressed={isOn}
                              onClick={() => toggleFormat(p.id, fmt)}
                              className={`min-w-[38px] h-9 px-2.5 rounded-lg text-xs font-extrabold border transition ${
                                isOn ? 'border-transparent shadow-sm' : mutedSurface
                              }`}
                              style={
                                isOn
                                  ? isDarkMode
                                    ? { backgroundColor: theme.accent400, color: theme.accentText }
                                    : { backgroundColor: theme.dark900, color: theme.accent400 }
                                  : undefined
                              }
                            >
                              {short}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className={`px-4 pt-3 pb-[calc(0.75rem+max(1.25rem,env(safe-area-inset-bottom)))] border-t grid grid-cols-2 gap-2 shrink-0 ${borderLineClass}`}>
          <button type="button" onClick={onClose} {...btnProps('secondary', 'md', 'w-full')}>
            Cancel
          </button>
          <button type="button" onClick={handleSave} {...btnProps('primary', 'md', 'w-full')}>
            {isAddMode ? 'Add Match' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
