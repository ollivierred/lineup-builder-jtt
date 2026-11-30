import { useEffect, useRef, useState } from 'react';
import type { MutableRefObject, PointerEvent as ReactPointerEvent } from 'react';
import type {
  AppTheme,
  Court,
  ExportMessageMode,
  ExportSubTab,
  MatchHistoryEntry,
  Player,
  PlayerStats,
  SettingsTab,
  Team,
  TemplateKey,
  UiStyles
} from '../types';
import { getPlayerName } from '../utils/teamHelpers';
import { Copy, Info, Trash, Zap } from './Icons';

const SWIPE_REVEAL_PX = 88;
const SWIPE_OPEN_THRESHOLD = 44;

interface SwipeableHistoryRowProps {
  match: MatchHistoryEntry;
  isOpen: boolean;
  onOpen: (matchId: string) => void;
  onClose: () => void;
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

  const getFullDeleteThreshold = (width: number) => Math.max(150, Math.min(220, width * 0.52));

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
    const clamped = Math.min(0, Math.max(-st.width * 0.72, rawOffset));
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
    const fullThreshold = getFullDeleteThreshold(st.width);
    if (finalOffset <= -fullThreshold) {
      offsetRef.current = -st.width;
      setOffsetX(-st.width);
      onClose();
      onDelete(match.id);
      return;
    }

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

  const willFullDelete = isDragging && offsetX <= -getFullDeleteThreshold(dragRef.current?.width || 320);

  return (
    <div ref={rowRef} className="relative overflow-hidden select-none">
      {/* REVEALED DELETE BACKDROP */}
      <div
        className={`absolute inset-0 flex items-center justify-end transition-colors ${
          willFullDelete ? 'bg-rose-600' : 'bg-rose-500'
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
          <span>{willFullDelete ? 'Release' : 'Delete'}</span>
        </button>
      </div>

      {/* DRAGGABLE FOREGROUND ROW */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClick={() => {
          if (didDragRef.current) return;
          if (isOpen) onClose();
        }}
        className={`relative py-3 pr-1 flex items-center justify-between gap-2 touch-pan-y cursor-grab active:cursor-grabbing ${
          isDarkMode ? 'bg-slate-900' : 'bg-white'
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
          <div className={`text-xs mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {match.date} • {match.homeAway || 'Home'} • {(match.entries || []).length} players
          </div>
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
  isQuickScoreMode: boolean;
  setIsQuickScoreMode: React.Dispatch<React.SetStateAction<boolean>>;
  quickScoreRefs: MutableRefObject<Array<HTMLInputElement | null>>;
  handleQuickScoreInput: (courtId: string, side: 'our' | 'opp', value: string, flatIdx: number) => void;
  setActiveScorecardCourtId: (courtId: string | null) => void;
  isLogTeamPickerOpen: boolean;
  setIsLogTeamPickerOpen: (open: boolean) => void;
  selectedLogTeamIds: Set<string>;
  setSelectedLogTeamIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  confirmLogSelectedTeams: () => void;
  deleteLoggedMatch: (matchId: string) => void;
  lineupTextMessage: string;
  coachTextMessage: string;
  copyPlainText: (text: string, label?: string) => void;
  setSettingsTemplateTab: (tab: TemplateKey) => void;
  openSettingsModal: (tab?: SettingsTab) => void;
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
  isQuickScoreMode,
  setIsQuickScoreMode,
  quickScoreRefs,
  handleQuickScoreInput,
  setActiveScorecardCourtId,
  isLogTeamPickerOpen,
  setIsLogTeamPickerOpen,
  selectedLogTeamIds,
  setSelectedLogTeamIds,
  confirmLogSelectedTeams,
  deleteLoggedMatch,
  lineupTextMessage,
  coachTextMessage,
  copyPlainText,
  setSettingsTemplateTab,
  openSettingsModal,
  isViewOnlyMode,
  showToast,
  isDarkMode,
  theme,
  ui
}: ExportTabProps) {
  const m = activeTeam.matchInfo;
  const { cardSurface, mutedSurface, inputSurface, subtleText, btnProps } = ui;
  const [openSwipeMatchId, setOpenSwipeMatchId] = useState<string | null>(null);
  useEffect(() => {
    setOpenSwipeMatchId(null);
  }, [activeTeam.id]);
  let flatQuickScoreIdx = 0;

  const subTabs: Array<[ExportSubTab, string]> = [
    ['messages', 'Messages'],
    ['scorecard', 'Scorecard'],
    ['history', 'History']
  ];

  const messageModes: Array<[ExportMessageMode, string]> = [
    ['lineup', 'Lineup Text'],
    ['coach', 'Coach Text']
  ];

  return (
    <div className="space-y-3.5">
      <div
        role="tablist"
        aria-label="Export sections"
        className={`grid grid-cols-3 p-1 rounded-2xl border shadow-sm gap-1 ${cardSurface}`}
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
          <section className={`rounded-2xl border shadow-sm p-5 text-center space-y-3 ${cardSurface}`}>
            {teams.length > 1 && (
              <div className="pb-2 border-b border-slate-200/30 text-center">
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
          <section className="space-y-3">
            <div className={`rounded-2xl border shadow-sm overflow-hidden ${cardSurface}`}>
              <div className={`border-b px-3.5 pt-3 pb-3.5 text-center space-y-1.5 ${mutedSurface}`}>
                <div className="flex justify-end">
                  <button
                    type="button"
                    aria-pressed={isQuickScoreMode}
                    onClick={() => {
                      if (isViewOnlyMode) return showToast('View-Only Mode is active');
                      setIsQuickScoreMode((q) => !q);
                    }}
                    {...btnProps(isQuickScoreMode ? 'primary' : 'secondary', 'sm', 'shrink-0')}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Quick Score</span>
                  </button>
                </div>

                <div className={`text-xs font-extrabold uppercase tracking-wide ${subtleText}`}>
                  Total Games Won
                </div>

                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-sm font-extrabold leading-snug">
                  <span className="break-words text-right">{activeTeam.name || 'My JTT Team'}</span>
                  <span className={`text-xs font-bold ${subtleText}`}>vs</span>
                  <span className="break-words text-left">{m.opponent.trim() || 'Opponent'}</span>
                </div>

                <div className="flex items-center justify-center gap-3 text-3xl font-black leading-none pt-1">
                  <span className={ourGames > oppGames ? 'text-emerald-600 dark:text-emerald-400' : ''}>{ourGames}</span>
                  <span className="text-slate-400 font-bold" aria-hidden="true">-</span>
                  <span className={oppGames > ourGames ? 'text-emerald-600 dark:text-emerald-400' : ''}>{oppGames}</span>
                </div>

                <div className={`pt-1 text-xs font-medium ${subtleText}`}>
                  {m.date || 'Match Day'} • {m.location.trim() || '—'}
                </div>
              </div>

              <div className="divide-y divide-slate-200/30">
                {[
                  { title: `${m.doublesTime || 'Time TBD'} - Doubles`, courts: doublesCourts },
                  { title: `${m.singlesTime || 'Time TBD'} - Singles`, courts: singlesCourts }
                ]
                  .filter((sec) => sec.courts.length > 0)
                  .map((sec) => (
                    <div key={sec.title}>
                      <div className={`px-3.5 py-2.5 border-b border-slate-200/30 text-xs font-extrabold uppercase tracking-wide ${subtleText} ${mutedSurface}`}>
                        {sec.title}
                      </div>
                      <div className="divide-y divide-slate-200/30">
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
                              role={isQuickScoreMode ? undefined : 'button'}
                              tabIndex={isQuickScoreMode ? undefined : 0}
                              aria-label={isQuickScoreMode ? undefined : `Edit score and opponents for ${c.label}`}
                              onClick={() => {
                                if (!isQuickScoreMode) openDrawer();
                              }}
                              onKeyDown={(e) => {
                                if (!isQuickScoreMode && (e.key === 'Enter' || e.key === ' ')) {
                                  e.preventDefault();
                                  openDrawer();
                                }
                              }}
                              className={`px-3.5 py-3 flex items-center justify-between gap-2.5 ${
                                isQuickScoreMode ? '' : 'cursor-pointer hover:bg-slate-500/5'
                              }`}
                            >
                              <div className="min-w-0 flex-1 space-y-1">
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
                              </div>

                              {isQuickScoreMode ? (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <input
                                    ref={(el) => {
                                      quickScoreRefs.current[ourInputIdx] = el;
                                    }}
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={2}
                                    aria-label={`${activeTeam.name} score for ${c.label}`}
                                    value={c.ourScore}
                                    onChange={(e) => handleQuickScoreInput(c.id, 'our', e.target.value, ourInputIdx)}
                                    className={`w-11 h-11 rounded-xl border text-center text-base font-black ${inputSurface}`}
                                  />
                                  <span className="text-slate-400 font-bold" aria-hidden="true">-</span>
                                  <input
                                    ref={(el) => {
                                      quickScoreRefs.current[oppInputIdx] = el;
                                    }}
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={2}
                                    aria-label={`Opponent score for ${c.label}`}
                                    value={c.oppScore}
                                    onChange={(e) => handleQuickScoreInput(c.id, 'opp', e.target.value, oppInputIdx)}
                                    className={`w-11 h-11 rounded-xl border text-center text-base font-black ${inputSurface}`}
                                  />
                                </div>
                              ) : (
                                <div className="flex flex-col items-center gap-1 shrink-0">
                                  <div className="flex items-center gap-1.5">
                                    <div
                                      className={`w-11 h-11 rounded-xl border flex items-center justify-center text-base font-black ${
                                        weWon
                                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                                          : 'border-dashed border-slate-400/50'
                                      }`}
                                    >
                                      {c.ourScore || '–'}
                                    </div>
                                    <span className="text-slate-400 font-bold" aria-hidden="true">-</span>
                                    <div className="w-11 h-11 rounded-xl border border-dashed border-slate-400/50 flex items-center justify-center text-base font-black">
                                      {c.oppScore || '–'}
                                    </div>
                                  </div>
                                  {hasTb && (
                                    <span className={`text-[11px] font-bold tabular-nums ${subtleText}`}>
                                      TB {c.ourTb || '0'}-{c.oppTb || '0'}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
              </div>

              {subs.length > 0 && (
                <div className={`px-3.5 py-3 border-t border-slate-200/30 text-xs leading-relaxed ${mutedSurface}`}>
                  <span className="font-extrabold">Matchplay / Subs:</span> {subs.map((s) => s.name).join(', ')}
                </div>
              )}
            </div>
          </section>
        )
      )}

      {/* SUB-TAB: HISTORY */}
      {exportSubTab === 'history' && (
        <div className="space-y-3.5">
          <section className={`rounded-2xl border shadow-sm p-4 space-y-3 ${cardSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold">Match Log</h2>
                <p className={`text-xs mt-0.5 ${subtleText}`}>
                  {activeTeam.history.length} match{activeTeam.history.length === 1 ? '' : 'es'} recorded
                  {activeTeam.history.length > 0 ? ' • Swipe left to delete' : ''}
                </p>
              </div>
              {!isLogTeamPickerOpen && (
                <button
                  type="button"
                  onClick={() => {
                    if (isViewOnlyMode) return showToast('View-Only Mode is active');
                    setSelectedLogTeamIds(new Set([activeTeam.id]));
                    setIsLogTeamPickerOpen(true);
                  }}
                  {...btnProps('primary', 'md')}
                >
                  ✓ Log Current Match
                </button>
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

            <div className="divide-y divide-slate-200/30">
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
                    onDelete={deleteLoggedMatch}
                    isViewOnlyMode={isViewOnlyMode}
                    showToast={showToast}
                    isDarkMode={isDarkMode}
                  />
                ))
              )}
            </div>
          </section>

          <section className={`rounded-2xl border shadow-sm p-4 space-y-2.5 ${cardSurface}`}>
            <h2 className="text-base font-extrabold">Season Roster Summary</h2>
            <div className="divide-y divide-slate-200/30">
              {activeTeam.players.map((p) => {
                const st = playerStats[p.id] || { totalPlayed: 0, doubles: 0, singles: 0, timesOut: 0 };
                return (
                  <div key={p.id} className="py-2.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <span className="text-sm font-bold break-words">{p.name}</span>
                    <span className={`text-xs font-semibold shrink-0 ${subtleText}`}>
                      Played {st.totalPlayed} ({st.doubles}D / {st.singles}S) • Out {st.timesOut}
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
        <section className={`rounded-2xl border shadow-sm p-4 space-y-3 ${cardSurface}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-extrabold">Match Messages</h2>
              <p className={`text-xs mt-0.5 leading-snug ${subtleText}`}>
                {exportMessageMode === 'lineup'
                  ? 'Formatted lineup & subs for parents and players'
                  : 'Clean court matchups to text the opposing coach'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {exportMessageMode === 'lineup' && (
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTemplateTab('lineup');
                    openSettingsModal('templates');
                  }}
                  {...btnProps('secondary', 'sm')}
                >
                  Edit
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  copyPlainText(
                    exportMessageMode === 'lineup' ? lineupTextMessage : coachTextMessage,
                    exportMessageMode === 'lineup' ? 'Lineup text' : 'Coach text'
                  )
                }
                aria-label="Copy message"
                {...btnProps('primary', 'sm', 'shrink-0')}
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Export message type"
            className={`grid grid-cols-2 p-1 rounded-xl ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}
          >
            {messageModes.map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={exportMessageMode === id}
                onClick={() => setExportMessageMode(id)}
                className={`min-h-[36px] py-2 rounded-lg text-sm transition ${
                  exportMessageMode === id
                    ? 'bg-white text-slate-900 font-bold shadow-sm'
                    : isDarkMode
                      ? 'font-semibold text-slate-300 hover:text-white'
                      : 'font-semibold text-slate-600 hover:text-slate-900'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <pre className={`p-3.5 rounded-xl border text-sm font-sans whitespace-pre-wrap leading-relaxed select-all ${mutedSurface}`}>
            {exportMessageMode === 'lineup' ? lineupTextMessage : coachTextMessage}
          </pre>
        </section>
      )}
    </div>
  );
}
