import { useEffect, useRef, useState } from 'react';
import type { MutableRefObject, PointerEvent as ReactPointerEvent } from 'react';
import type {
  AppTheme,
  Court,
  ExportMessageMode,
  ExportSubTab,
  HomeAway,
  MatchHistoryEntry,
  MatchHistoryPlayerEntry,
  Player,
  PlayerStats,
  SettingsTab,
  Team,
  TemplateKey,
  UiStyles
} from '../types';
import { shareOrDownloadScorecardImage } from '../utils/scorecardImage';
import { getDeletedMatchDaysLeft, uid } from '../utils/storage';
import { getPlayerName } from '../utils/teamHelpers';
import { useDialogFocus } from '../utils/uiHelpers';
import { Check, ChevronDown, ChevronRight, Copy, Info, Plus, RotateCcw, Share, Trash, X } from './Icons';
import { MatchDatePicker } from './MatchDatePicker';

const SWIPE_REVEAL_PX = 88;
const SWIPE_OPEN_THRESHOLD = 44;

interface SwipeableHistoryRowProps {
  match: MatchHistoryEntry;
  isOpen: boolean;
  onOpen: (matchId: string) => void;
  onClose: () => void;
  onEdit: (match: MatchHistoryEntry) => void;
  onDelete: (matchId: string) => void;
  isViewOnlyMode: boolean;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
}

function SwipeableHistoryRow({
  match,
  isOpen,
  onOpen,
  onClose,
  onEdit,
  onDelete,
  isViewOnlyMode,
  showToast,
  isDarkMode
}: SwipeableHistoryRowProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseOffset: number;
    locked: 'x' | 'y' | null;
    width: number;
  } | null>(null);
  const didDragRef = useRef(false);
  const offsetRef = useRef(0);

  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (!isDragging) {
      const target = isOpen ? -SWIPE_REVEAL_PX : 0;
      offsetRef.current = target;
      setOffsetX(target);
    }
  }, [isOpen, isDragging]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const width = rowRef.current?.offsetWidth || 320;
    didDragRef.current = false;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffset: isOpen ? -SWIPE_REVEAL_PX : 0,
      locked: null,
      width
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;

    if (!st.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        st.locked = 'y';
        return;
      }
      if (isViewOnlyMode) {
        dragRef.current = null;
        showToast('View-Only Mode is active');
        return;
      }
      st.locked = 'x';
      didDragRef.current = true;
      setIsDragging(true);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }

    if (st.locked !== 'x') return;
    const rawOffset = st.baseOffset + dx;
    const clamped = Math.min(0, Math.max(-SWIPE_REVEAL_PX - 24, rawOffset));
    offsetRef.current = clamped;
    setOffsetX(clamped);
  };

  const finishDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (st.locked !== 'x') {
      setIsDragging(false);
      return;
    }

    setIsDragging(false);
    const finalOffset = offsetRef.current;

    if (finalOffset <= -SWIPE_OPEN_THRESHOLD) {
      offsetRef.current = -SWIPE_REVEAL_PX;
      setOffsetX(-SWIPE_REVEAL_PX);
      onOpen(match.id);
    } else {
      offsetRef.current = 0;
      setOffsetX(0);
      if (isOpen) onClose();
    }
  };

  return (
    <div ref={rowRef} className="relative overflow-hidden select-none">
      {/* REVEALED DELETE BACKDROP */}
      <div
        className={`absolute inset-0 flex items-center justify-end bg-rose-500 transition-opacity ${
          offsetX < 0 || isOpen || isDragging ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          tabIndex={isViewOnlyMode ? -1 : 0}
          disabled={isViewOnlyMode}
          onFocus={() => {
            if (!isViewOnlyMode && !isOpen) onOpen(match.id);
          }}
          onBlur={(e) => {
            if (isOpen && !rowRef.current?.contains(e.relatedTarget as Node | null)) {
              onClose();
            }
          }}
          onClick={() => {
            onClose();
            onDelete(match.id);
          }}
          aria-label={`Delete match vs ${match.opponent || 'Opponent'} on ${match.date}`}
          className="h-full px-5 flex items-center justify-center gap-1.5 text-white text-xs font-black uppercase tracking-wide active:bg-rose-700 transition"
          style={{ minWidth: `${SWIPE_REVEAL_PX}px` }}
        >
          <Trash className="w-4 h-4" />
          <span>Delete</span>
        </button>
      </div>

      {/* DRAGGABLE FOREGROUND ROW */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`Edit match vs ${match.opponent || 'Opponent'} on ${match.date}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (isViewOnlyMode) {
              showToast('View-Only Mode is active');
            } else {
              onEdit(match);
            }
          }
        }}
        onClick={() => {
          if (didDragRef.current) return;
          if (isOpen) {
            onClose();
            return;
          }
          if (isViewOnlyMode) {
            showToast('View-Only Mode is active');
            return;
          }
          onEdit(match);
        }}
        className={`relative py-3 pr-1 flex items-center justify-between gap-2 touch-pan-y cursor-pointer ${
          isDarkMode ? 'bg-slate-900 hover:bg-slate-800' : 'bg-white hover:bg-slate-50'
        } ${isDragging ? '' : 'transition-transform duration-200 ease-out'}`}
        style={{ transform: `translateX(${offsetX}px)` }}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {match.result && (
              <span
                className={`px-2 py-0.5 rounded-md text-xs font-black ${
                  match.result === 'W'
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : match.result === 'L'
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                }`}
              >
                {match.result}
                {match.scoreSummary ? ` ${match.scoreSummary}` : ''}
              </span>
            )}
            <span className="text-sm font-extrabold break-words">vs {match.opponent || 'Opponent'}</span>
          </div>
          <div className={`text-xs mt-0.5 tabular-nums ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {match.date} · {match.homeAway || 'Home'} ·{' '}
            {(() => {
              const uniqueCount = new Set(
                (match.entries || []).map((e) => e.playerId).filter(Boolean)
              ).size;
              return `${uniqueCount} player${uniqueCount === 1 ? '' : 's'}`;
            })()}
          </div>
        </div>
        <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" />
      </div>
    </div>
  );
}

interface EditMatchModalProps {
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

function EditMatchModal({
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
  const dialogRef = useDialogFocus();
  const isAddMode = mode === 'add';

  const [opponent, setOpponent] = useState(match.opponent || '');
  const [date, setDate] = useState(match.date || '');
  const [homeAway, setHomeAway] = useState<HomeAway>(match.homeAway === 'Away' ? 'Away' : 'Home');
  const [scoreSummary, setScoreSummary] = useState(match.scoreSummary || '');
  const [result, setResult] = useState<'' | 'W' | 'L' | 'T'>(match.result || '');
  const [insertPosition, setInsertPosition] = useState<'top' | 'bottom'>('bottom');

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

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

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
    setPlayerFormats((prev) => {
      const nextSet = new Set(prev[playerId] || []);
      if (nextSet.has(fmt)) nextSet.delete(fmt);
      else nextSet.add(fmt);
      return { ...prev, [playerId]: nextSet };
    });
  };

  const handleSave = () => {
    const updatedEntries: MatchHistoryPlayerEntry[] = [...preservedExternalEntries];
    players.forEach((p) => {
      const formats = playerFormats[p.id];
      if (!formats) return;
      (['Doubles', 'Singles', 'Mixed'] as const).forEach((fmt) => {
        if (formats.has(fmt)) {
          updatedEntries.push({ playerId: p.id, format: fmt });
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
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-match-modal-title"
    >
      <div className="fixed inset-0 hidden sm:block" onClick={onClose} />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`relative z-10 w-full h-[100dvh] sm:h-auto sm:max-h-[85vh] sm:max-w-md sm:rounded-3xl border shadow-2xl flex flex-col overflow-hidden outline-none ${cardSurface}`}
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
            onClick={onClose}
            aria-label={isAddMode ? 'Close add past match' : 'Close edit match'}
            {...btnProps('secondary', 'icon')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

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
                                  ? { backgroundColor: theme.dark900, color: theme.accent400 }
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

interface ExportTabProps {
  activeTeam: Team;
  teams: Team[];
  doublesCourts: Court[];
  singlesCourts: Court[];
  subs: Player[];
  playerStats: Record<string, PlayerStats>;
  ourGames: number;
  oppGames: number;
  exportSubTab: ExportSubTab;
  setExportSubTab: (tab: ExportSubTab) => void;
  exportMessageMode: ExportMessageMode;
  setExportMessageMode: (mode: ExportMessageMode) => void;
  quickScoreRefs: MutableRefObject<Array<HTMLInputElement | null>>;
  handleQuickScoreInput: (courtId: string, side: 'our' | 'opp', value: string, flatIdx: number) => void;
  setActiveScorecardCourtId: (courtId: string | null) => void;
  isLogTeamPickerOpen: boolean;
  setIsLogTeamPickerOpen: (open: boolean) => void;
  selectedLogTeamIds: Set<string>;
  setSelectedLogTeamIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  confirmLogSelectedTeams: () => void;
  deleteLoggedMatch: (matchId: string) => void;
  restoreDeletedMatch: (matchId: string) => void;
  permanentlyDeleteMatch: (matchId: string) => void;
  emptyDeletedMatches: () => void;
  lastDeletedMatch: { teamId: string; match: MatchHistoryEntry } | null;
  onUndoDeleteMatch: () => void;
  onDismissDeletedMatch: () => void;
  updateLoggedMatch: (updated: MatchHistoryEntry) => void;
  addPastMatch: (entry: MatchHistoryEntry, position?: 'top' | 'bottom') => void;
  lineupTextMessage: string;
  coachTextMessage: string;
  copyPlainText: (text: string, label?: string) => void;
  setSettingsTemplateTab: (tab: TemplateKey) => void;
  openSettingsModal: (tab?: SettingsTab) => void;
  isTeamLogged: boolean;
  logActiveTeamFromScorecard: () => void;
  isViewOnlyMode: boolean;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function ExportTab({
  activeTeam,
  teams,
  doublesCourts,
  singlesCourts,
  subs,
  playerStats,
  ourGames,
  oppGames,
  exportSubTab,
  setExportSubTab,
  exportMessageMode,
  setExportMessageMode,
  quickScoreRefs,
  handleQuickScoreInput,
  setActiveScorecardCourtId,
  isLogTeamPickerOpen,
  setIsLogTeamPickerOpen,
  selectedLogTeamIds,
  setSelectedLogTeamIds,
  confirmLogSelectedTeams,
  deleteLoggedMatch,
  restoreDeletedMatch,
  permanentlyDeleteMatch,
  emptyDeletedMatches,
  lastDeletedMatch,
  onUndoDeleteMatch,
  onDismissDeletedMatch,
  updateLoggedMatch,
  addPastMatch,
  lineupTextMessage,
  coachTextMessage,
  copyPlainText,
  setSettingsTemplateTab,
  openSettingsModal,
  isTeamLogged,
  logActiveTeamFromScorecard,
  isViewOnlyMode,
  showToast,
  isDarkMode,
  theme,
  ui
}: ExportTabProps) {
  const m = activeTeam.matchInfo;
  const { cardSurface, mutedSurface, inputSurface, subtleText, dividerClass, borderLineClass, segmentedTrack, segmentedTabProps, btnProps } = ui;
  const [openSwipeMatchId, setOpenSwipeMatchId] = useState<string | null>(null);
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);
  const [isAddingPastMatch, setIsAddingPastMatch] = useState(false);
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [isTrashOpen, setIsTrashOpen] = useState(false);
  const [confirmDeleteTrashId, setConfirmDeleteTrashId] = useState<string | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  useEffect(() => {
    setOpenSwipeMatchId(null);
    setEditingMatchId(null);
    setIsAddingPastMatch(false);
    setIsTrashOpen(false);
    setConfirmDeleteTrashId(null);
    setConfirmEmptyTrash(false);
  }, [activeTeam.id]);
  const deletedMatches = activeTeam.deletedHistory || [];
  const editingMatch = editingMatchId
    ? activeTeam.history.find((h) => h.id === editingMatchId) || null
    : null;
  let flatQuickScoreIdx = 0;

  const handleShareScorecardImage = async () => {
    if (isExportingImage) return;
    setIsExportingImage(true);
    try {
      const outcome = await shareOrDownloadScorecardImage({
        team: activeTeam,
        doublesCourts,
        singlesCourts,
        subs,
        ourGames,
        oppGames,
        theme
      });
      if (outcome === 'downloaded') {
        showToast('Scorecard image saved');
      }
    } catch {
      showToast('Could not create scorecard image');
    } finally {
      setIsExportingImage(false);
    }
  };

  const subTabs: Array<[ExportSubTab, string]> = [
    ['messages', 'Messages'],
    ['scorecard', 'Scorecard'],
    ['history', 'History']
  ];

  const messageModes: Array<[ExportMessageMode, string]> = [
    ['lineup', 'Lineup'],
    ['coach', 'Coach']
  ];

  return (
    <div className="space-y-3.5">
      <div
        role="tablist"
        aria-label="Export sections"
        className={`max-w-lg mx-auto w-full grid grid-cols-3 p-1 rounded-2xl border shadow-sm gap-1 ${cardSurface}`}
      >
        {subTabs.map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={exportSubTab === id}
            onClick={() => setExportSubTab(id)}
            className="min-h-[38px] py-2 px-1.5 rounded-xl text-sm transition truncate font-bold"
            style={
              exportSubTab === id
                ? { backgroundColor: theme.dark900, color: theme.accent400 }
                : { color: isDarkMode ? '#94A3B8' : '#475569' }
            }
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* SUB-TAB: SCORECARD */}
      {exportSubTab === 'scorecard' && (
        (m.homeAway || 'Home') === 'Away' ? (
          <section className={`max-w-2xl mx-auto w-full rounded-2xl border shadow-sm p-5 text-center space-y-3 ${cardSurface}`}>
            {teams.length > 1 && (
              <div className={`pb-2 border-b text-center ${borderLineClass}`}>
                <div className="text-sm font-extrabold break-words">{activeTeam.name}</div>
                <div className={`text-xs font-semibold ${subtleText}`}>Away Match</div>
              </div>
            )}

            <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${mutedSurface}`}>
              <Info className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-extrabold">No Scorecard or Scores Recorded for Away Matches</h2>
              <p className={`text-sm max-w-xs mx-auto leading-relaxed ${subtleText}`}>
                Scorecards and game scores are only tracked for Home matches. You can log this match from History or the Home dashboard, or share Coach Text below.
              </p>
            </div>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setExportSubTab('messages');
                  setExportMessageMode('coach');
                }}
                {...btnProps('secondary', 'md')}
              >
                View Coach Text
              </button>
            </div>
          </section>
        ) : (
          <section className="max-w-2xl mx-auto w-full space-y-3">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className={`text-xs font-semibold truncate ${subtleText}`}>
                Tap any court for opponents &amp; tiebreaks
              </span>
              <button
                type="button"
                disabled={isExportingImage}
                onClick={handleShareScorecardImage}
                {...btnProps('secondary', 'sm', 'shrink-0 whitespace-nowrap')}
              >
                <Share className="w-3.5 h-3.5" />
                <span>{isExportingImage ? 'Creating...' : 'Share Image'}</span>
              </button>
            </div>
            <div className={`rounded-2xl border shadow-sm overflow-hidden ${cardSurface}`}>
              <div className={`border-b px-3.5 py-3.5 text-center space-y-1.5 ${mutedSurface}`}>
                <div className={`text-xs font-extrabold uppercase tracking-wide ${subtleText}`}>
                  Total Games Won
                </div>

                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-sm font-extrabold leading-snug">
                  <span className="break-words text-right">{activeTeam.name || 'My JTT Team'}</span>
                  <span className={`text-xs font-bold ${subtleText}`}>vs</span>
                  <span className="break-words text-left">{m.opponent.trim() || 'Opponent'}</span>
                </div>

                <div className="flex items-center justify-center gap-3 text-3xl font-black leading-none pt-1 tabular-nums">
                  <span className={ourGames > oppGames ? 'text-emerald-600 dark:text-emerald-400' : ''}>{ourGames}</span>
                  <span className="text-slate-400 font-bold" aria-hidden="true">-</span>
                  <span className={oppGames > ourGames ? 'text-emerald-600 dark:text-emerald-400' : ''}>{oppGames}</span>
                </div>

                <div className={`pt-1 text-xs font-medium tabular-nums ${subtleText}`}>
                  {m.date || 'Match Day'} · {m.location.trim() || '—'}
                </div>
              </div>

              <div className={`divide-y ${dividerClass}`}>
                {[
                  { title: `${m.doublesTime || 'Time TBD'} - Doubles`, courts: doublesCourts },
                  { title: `${m.singlesTime || 'Time TBD'} - Singles`, courts: singlesCourts }
                ]
                  .filter((sec) => sec.courts.length > 0)
                  .map((sec) => (
                    <div key={sec.title}>
                      <div className={`px-3.5 py-2.5 border-b text-xs font-extrabold uppercase tracking-wide ${borderLineClass} ${subtleText} ${mutedSurface}`}>
                        {sec.title}
                      </div>
                      <div className={`divide-y ${dividerClass}`}>
                        {sec.courts.map((c) => {
                          const ourNames = c.slots.map((pid) => getPlayerName(activeTeam, pid) || 'Open');
                          const oppNames = (c.oppNames || []).filter(Boolean);
                          const oVal = parseInt(c.ourScore, 10);
                          const aVal = parseInt(c.oppScore, 10);
                          const weWon = !Number.isNaN(oVal) && !Number.isNaN(aVal) && oVal > aVal;
                          const hasTb = Boolean(c.ourTb || c.oppTb);
                          const ourInputIdx = flatQuickScoreIdx++;
                          const oppInputIdx = flatQuickScoreIdx++;

                          const openDrawer = () => {
                            if (isViewOnlyMode) return showToast('View-Only Mode is active');
                            setActiveScorecardCourtId(c.id);
                          };

                          return (
                            <div
                              key={c.id}
                              className="px-3.5 py-3 flex items-center justify-between gap-2.5"
                            >
                              <button
                                type="button"
                                onClick={openDrawer}
                                aria-label={`Edit opponents and tiebreak for ${c.label}`}
                                className="min-w-0 flex-1 text-left space-y-1 rounded-xl -my-1 -ml-1.5 px-1.5 py-1 hover:bg-slate-500/5 active:bg-slate-500/10 transition"
                              >
                                <div className={`text-xs font-extrabold uppercase tracking-wide ${subtleText}`}>
                                  {c.label}
                                </div>
                                <div className="space-y-0.5">
                                  {ourNames.map((n, nIdx) => (
                                    <div key={nIdx} className="text-sm font-extrabold break-words leading-snug">
                                      {n}
                                    </div>
                                  ))}
                                </div>
                                <div className={`text-xs font-medium break-words leading-snug ${subtleText}`}>
                                  vs {oppNames.join(' / ') || 'Tap to add opponent'}
                                </div>
                              </button>

                              <div className="flex flex-col items-center gap-1 shrink-0">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    ref={(el) => {
                                      quickScoreRefs.current[ourInputIdx] = el;
                                    }}
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={2}
                                    readOnly={isViewOnlyMode}
                                    placeholder="–"
                                    aria-label={`${activeTeam.name} score for ${c.label}`}
                                    value={c.ourScore}
                                    onClick={() => {
                                      if (isViewOnlyMode) showToast('View-Only Mode is active');
                                    }}
                                    onChange={(e) => handleQuickScoreInput(c.id, 'our', e.target.value, ourInputIdx)}
                                    className={`w-11 h-11 rounded-xl border text-center text-base font-black tabular-nums ${
                                      weWon
                                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                                        : inputSurface
                                    }`}
                                  />
                                  <span className="text-slate-400 font-bold" aria-hidden="true">-</span>
                                  <input
                                    ref={(el) => {
                                      quickScoreRefs.current[oppInputIdx] = el;
                                    }}
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={2}
                                    readOnly={isViewOnlyMode}
                                    placeholder="–"
                                    aria-label={`Opponent score for ${c.label}`}
                                    value={c.oppScore}
                                    onClick={() => {
                                      if (isViewOnlyMode) showToast('View-Only Mode is active');
                                    }}
                                    onChange={(e) => handleQuickScoreInput(c.id, 'opp', e.target.value, oppInputIdx)}
                                    className={`w-11 h-11 rounded-xl border text-center text-base font-black tabular-nums ${inputSurface}`}
                                  />
                                </div>
                                {hasTb && (
                                  <button
                                    type="button"
                                    onClick={openDrawer}
                                    className={`text-[11px] font-bold tabular-nums hover:underline ${subtleText}`}
                                  >
                                    TB {c.ourTb || '0'}-{c.oppTb || '0'}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
              </div>

              {subs.length > 0 && (
                <div className={`px-3.5 py-3 border-t text-xs leading-relaxed ${borderLineClass} ${mutedSurface}`}>
                  <span className="font-extrabold">Matchplay / Subs:</span> {subs.map((s) => s.name).join(', ')}
                </div>
              )}
            </div>

            <div className={`rounded-2xl border shadow-sm px-3.5 py-3 flex items-center justify-between gap-2.5 ${cardSurface}`}>
              {isTeamLogged ? (
                <>
                  <div className="min-w-0 flex items-center gap-1.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    <Check className="w-4 h-4 shrink-0" />
                    <span className="truncate">Match logged to History</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExportSubTab('history')}
                    {...btnProps('secondary', 'sm', 'shrink-0')}
                  >
                    View History
                  </button>
                </>
              ) : (
                <>
                  <span className={`text-sm font-bold leading-snug ${subtleText}`}>
                    Done scoring? Save to Season History
                  </span>
                  <button
                    type="button"
                    onClick={logActiveTeamFromScorecard}
                    {...btnProps('primary', 'sm', 'shrink-0 whitespace-nowrap')}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Log Match</span>
                  </button>
                </>
              )}
            </div>
          </section>
        )
      )}

      {/* SUB-TAB: HISTORY */}
      {exportSubTab === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-5 items-start">
          <section className={`lg:col-span-7 min-w-0 rounded-2xl border shadow-sm p-4 space-y-3 ${cardSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold">Match Log</h2>
                <p className={`text-xs mt-0.5 tabular-nums ${subtleText}`}>
                  {activeTeam.history.length} match{activeTeam.history.length === 1 ? '' : 'es'} recorded
                  {activeTeam.history.length > 0 ? ' · Tap to edit · Swipe to delete' : ''}
                </p>
              </div>
              {!isLogTeamPickerOpen && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      if (isViewOnlyMode) return showToast('View-Only Mode is active');
                      setIsAddingPastMatch(true);
                    }}
                    {...btnProps('secondary', 'sm')}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Past</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isViewOnlyMode) return showToast('View-Only Mode is active');
                      setSelectedLogTeamIds(new Set([activeTeam.id]));
                      setIsLogTeamPickerOpen(true);
                    }}
                    {...btnProps('primary', 'sm')}
                  >
                    ✓ Log Current
                  </button>
                </div>
              )}
            </div>

            {isLogTeamPickerOpen && (
              <div className={`rounded-2xl border p-3.5 space-y-2.5 ${mutedSurface}`}>
                <div className="text-sm font-extrabold">Select team(s) to log:</div>
                <div className="flex flex-wrap gap-1.5">
                  {teams.map((t) => {
                    const sel = selectedLogTeamIds.has(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={sel}
                        onClick={() => {
                          setSelectedLogTeamIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(t.id)) {
                              if (next.size > 1) next.delete(t.id);
                            } else {
                              next.add(t.id);
                            }
                            return next;
                          });
                        }}
                        {...btnProps(sel ? 'primary' : 'secondary', 'sm')}
                      >
                        {t.name}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setIsLogTeamPickerOpen(false)} {...btnProps('secondary', 'sm')}>
                    Cancel
                  </button>
                  <button type="button" onClick={confirmLogSelectedTeams} {...btnProps('primary', 'sm')}>
                    Confirm
                  </button>
                </div>
              </div>
            )}

            {lastDeletedMatch && lastDeletedMatch.teamId === activeTeam.id && (
              <div
                role="status"
                className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5 ${
                  isDarkMode
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-100'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                <span className="text-xs font-semibold leading-snug min-w-0 break-words">
                  Removed vs {lastDeletedMatch.match.opponent || 'Opponent'} ({lastDeletedMatch.match.date})
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={onUndoDeleteMatch}
                    {...btnProps('primary', 'sm', 'min-h-[36px] px-3')}
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={onDismissDeletedMatch}
                    aria-label="Dismiss undo notice"
                    className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg transition-colors ${
                      isDarkMode
                        ? 'text-amber-200/80 hover:bg-amber-400/20'
                        : 'text-amber-800/80 hover:bg-amber-200/60'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div className={`divide-y ${dividerClass}`}>
              {activeTeam.history.length === 0 ? (
                <p className={`py-4 text-center text-sm ${subtleText}`}>No matches logged yet.</p>
              ) : (
                activeTeam.history.map((match) => (
                  <SwipeableHistoryRow
                    key={match.id}
                    match={match}
                    isOpen={openSwipeMatchId === match.id}
                    onOpen={(id) => setOpenSwipeMatchId(id)}
                    onClose={() => setOpenSwipeMatchId(null)}
                    onEdit={(target) => setEditingMatchId(target.id)}
                    onDelete={deleteLoggedMatch}
                    isViewOnlyMode={isViewOnlyMode}
                    showToast={showToast}
                    isDarkMode={isDarkMode}
                  />
                ))
              )}
            </div>

            {deletedMatches.length > 0 && (
              <div className={`pt-2 border-t ${borderLineClass} space-y-2`}>
                <button
                  type="button"
                  onClick={() => {
                    setIsTrashOpen((o) => !o);
                    setConfirmDeleteTrashId(null);
                    setConfirmEmptyTrash(false);
                  }}
                  aria-expanded={isTrashOpen}
                  className={`w-full min-h-[42px] px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition ${
                    isDarkMode ? 'hover:bg-slate-800/70' : 'hover:bg-slate-100/80'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Trash className={`w-4 h-4 shrink-0 ${subtleText}`} />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold tracking-wide">
                        Recently Deleted ({deletedMatches.length})
                      </div>
                      <div className={`text-[11px] ${subtleText}`}>
                        Recoverable for 30 days · Synced across devices
                      </div>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform ${subtleText} ${
                      isTrashOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isTrashOpen && (
                  <div className={`rounded-xl border divide-y ${mutedSurface} ${dividerClass}`}>
                    {deletedMatches.map((item) => {
                      const daysLeft = getDeletedMatchDaysLeft(item.deletedAt);
                      const isConfirming = confirmDeleteTrashId === item.id;
                      const resBadge =
                        item.result === 'W'
                          ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                          : item.result === 'L'
                            ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
                            : 'bg-slate-500/15 text-slate-600 dark:text-slate-300';

                      return (
                        <div key={item.id} className="p-3 flex flex-wrap items-center justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-bold truncate">
                                vs {item.opponent || 'Opponent'}
                              </span>
                              {(item.result || item.scoreSummary) && (
                                <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${resBadge}`}>
                                  {item.result} {item.scoreSummary}
                                </span>
                              )}
                            </div>
                            <div className={`text-xs mt-0.5 tabular-nums ${subtleText}`}>
                              {item.date || 'Match Day'} · {daysLeft <= 0 ? 'Expires today' : `${daysLeft}d left`}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteTrashId(null);
                                restoreDeletedMatch(item.id);
                              }}
                              {...btnProps('primary', 'sm', 'min-h-[34px] px-2.5')}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Restore</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (isViewOnlyMode) return showToast('View-Only Mode is active');
                                if (isConfirming) {
                                  setConfirmDeleteTrashId(null);
                                  permanentlyDeleteMatch(item.id);
                                } else {
                                  setConfirmDeleteTrashId(item.id);
                                }
                              }}
                              {...btnProps(isConfirming ? 'destructive' : 'secondary', 'sm', 'min-h-[34px] px-2.5')}
                            >
                              {isConfirming ? 'Confirm?' : 'Delete'}
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {deletedMatches.length >= 2 && (
                      <div className="px-3 py-2 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (isViewOnlyMode) return showToast('View-Only Mode is active');
                            if (confirmEmptyTrash) {
                              setConfirmEmptyTrash(false);
                              emptyDeletedMatches();
                            } else {
                              setConfirmEmptyTrash(true);
                            }
                          }}
                          className={`text-xs font-bold px-2.5 py-1.5 rounded-lg transition ${
                            confirmEmptyTrash
                              ? 'bg-rose-600 text-white'
                              : 'text-rose-500 hover:bg-rose-500/10'
                          }`}
                        >
                          {confirmEmptyTrash ? 'Tap again to Empty Trash' : 'Empty Trash'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className={`lg:col-span-5 min-w-0 rounded-2xl border shadow-sm p-4 space-y-2.5 ${cardSurface}`}>
            <h2 className="text-base font-extrabold">Season Roster Summary</h2>
            <div className={`divide-y ${dividerClass}`}>
              {activeTeam.players.map((p) => {
                const st = playerStats[p.id] || { totalPlayed: 0, doubles: 0, singles: 0, timesOut: 0 };
                return (
                  <div key={p.id} className="py-2.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <span className="text-sm font-bold break-words">{p.name}</span>
                    <span className={`text-xs font-semibold shrink-0 tabular-nums ${subtleText}`}>
                      Played {st.totalPlayed} ({st.doubles}D / {st.singles}S) · Out {st.timesOut}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB: MESSAGES */}
      {exportSubTab === 'messages' && (
        <section className={`max-w-2xl mx-auto w-full rounded-2xl border shadow-sm p-4 space-y-3 ${cardSurface}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-extrabold">Match Messages</h2>
              <p className={`text-xs mt-0.5 leading-snug ${subtleText}`}>
                {exportMessageMode === 'lineup'
                  ? 'Formatted lineup & subs for parents and players'
                  : 'Clean court matchups to text the opposing coach'}
              </p>
            </div>
            {exportMessageMode === 'lineup' && (
              <button
                type="button"
                onClick={() => {
                  setSettingsTemplateTab('lineup');
                  openSettingsModal('templates');
                }}
                {...btnProps('secondary', 'sm', 'shrink-0')}
              >
                Edit Template
              </button>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Export message type"
            className={`grid grid-cols-2 p-1 rounded-xl gap-1 ${segmentedTrack}`}
          >
            {messageModes.map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={exportMessageMode === id}
                onClick={() => setExportMessageMode(id)}
                {...segmentedTabProps(exportMessageMode === id, 'py-2 text-sm')}
              >
                {lbl}
              </button>
            ))}
          </div>

          <pre className={`p-3.5 rounded-xl border text-sm font-sans whitespace-pre-wrap leading-relaxed select-all ${mutedSurface}`}>
            {exportMessageMode === 'lineup' ? lineupTextMessage : coachTextMessage}
          </pre>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                copyPlainText(
                  exportMessageMode === 'lineup' ? lineupTextMessage : coachTextMessage,
                  exportMessageMode === 'lineup' ? 'Lineup text' : 'Coach text'
                )
              }
              aria-label="Copy message"
              {...btnProps('secondary', 'sm', 'shrink-0')}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Message</span>
            </button>
          </div>
        </section>
      )}

      {editingMatch && (
        <EditMatchModal
          key={editingMatch.id}
          mode="edit"
          match={editingMatch}
          players={activeTeam.players}
          onSave={(updated) => updateLoggedMatch(updated)}
          onClose={() => setEditingMatchId(null)}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}

      {isAddingPastMatch && (
        <EditMatchModal
          key={`add-past-${activeTeam.id}`}
          mode="add"
          teamName={activeTeam.name}
          hasExistingHistory={activeTeam.history.length > 0}
          match={{
            id: uid('match'),
            date: '',
            opponent: '',
            homeAway: 'Home',
            result: '',
            scoreSummary: '',
            entries: []
          }}
          players={activeTeam.players}
          onSave={(entry, position) => addPastMatch(entry, position)}
          onClose={() => setIsAddingPastMatch(false)}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}
    </div>
  );
}
