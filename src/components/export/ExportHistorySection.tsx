import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type {
  AppTheme,
  MatchHistoryEntry,
  PlayerStats,
  Team,
  UiStyles
} from '../../types';
import { getDeletedMatchDaysLeft, uid } from '../../utils/storage';
import { ChevronDown, Plus, RotateCcw, Trash, X } from '../Icons';
import { EditMatchModal } from './EditMatchModal';
import { SwipeableHistoryRow } from './SwipeableHistoryRow';

interface ExportHistorySectionProps {
  activeTeam: Team;
  teams: Team[];
  playerStats: Record<string, PlayerStats>;
  isLogTeamPickerOpen: boolean;
  setIsLogTeamPickerOpen: (open: boolean) => void;
  selectedLogTeamIds: Set<string>;
  setSelectedLogTeamIds: Dispatch<SetStateAction<Set<string>>>;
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
  isViewOnlyMode: boolean;
  isWorkspaceOwner: boolean;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function ExportHistorySection({
  activeTeam,
  teams,
  playerStats,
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
  isViewOnlyMode,
  isWorkspaceOwner,
  showToast,
  isDarkMode,
  theme,
  ui
}: ExportHistorySectionProps) {
  const { cardSurface, mutedSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;
  const [openSwipeMatchId, setOpenSwipeMatchId] = useState<string | null>(null);
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);
  const [isAddingPastMatch, setIsAddingPastMatch] = useState(false);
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

  return (
    <>
      <div
        className={`lg:flex-1 min-w-0 flex flex-col ${
          isDarkMode ? 'lg:bg-[#0B1424]' : 'lg:bg-white'
        }`}
      >
        <div
          className={`lg:flex-1 grid grid-cols-1 phone-landscape:grid-cols-12 lg:grid-cols-12 gap-3.5 md:gap-4 phone-landscape:gap-3 lg:gap-0 lg:divide-x ${dividerClass}`}
        >
          <section
            className={`phone-landscape:col-span-7 lg:col-span-7 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-8 flex flex-col gap-3.5 phone-landscape:gap-2.5 ${cardSurface} lg:bg-transparent`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div>
                <h2 className="text-base md:text-lg font-black tracking-tight">Match Log</h2>
                <p className={`text-xs mt-0.5 tabular-nums ${subtleText}`}>
                  {activeTeam.history.length} match{activeTeam.history.length === 1 ? '' : 'es'} recorded
                  {activeTeam.history.length > 0 && isWorkspaceOwner && !isViewOnlyMode
                    ? ' · Tap to edit · Swipe to delete'
                    : ''}
                </p>
              </div>
              {!isLogTeamPickerOpen && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    aria-disabled={!isWorkspaceOwner || undefined}
                    title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
                    onClick={() => {
                      if (!isWorkspaceOwner) return showToast('Head Coach only');
                      if (isViewOnlyMode) return showToast('View-Only Mode is active');
                      setIsAddingPastMatch(true);
                    }}
                    {...btnProps('secondary', 'sm', !isWorkspaceOwner ? 'opacity-45 cursor-not-allowed' : '')}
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

            <div className={`flex-1 divide-y ${dividerClass}`}>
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
                    isWorkspaceOwner={isWorkspaceOwner}
                    showToast={showToast}
                    isDarkMode={isDarkMode}
                  />
                ))
              )}
            </div>

            {isWorkspaceOwner && deletedMatches.length > 0 && (
              <div className={`mt-auto pt-2 border-t ${borderLineClass} space-y-2 shrink-0`}>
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

          <section
            className={`phone-landscape:col-span-5 lg:col-span-5 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-8 flex flex-col gap-3 phone-landscape:gap-2.5 ${cardSurface} ${
              isDarkMode ? 'lg:bg-[#0F1B2E]/65' : 'lg:bg-[#F4F6FA]'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2 shrink-0">
              <h2 className="text-base md:text-lg font-black tracking-tight">Season Roster Summary</h2>
              <span className={`hidden md:inline text-[11px] font-bold ${subtleText}`}>
                Dbl · Sgl · Out
              </span>
            </div>
            <div className={`flex-1 divide-y ${dividerClass}`}>
              {activeTeam.players.map((p) => {
                const st = playerStats[p.id] || { totalPlayed: 0, doubles: 0, singles: 0, timesOut: 0 };
                const totalEvents = st.doubles + st.singles + st.timesOut;
                return (
                  <div key={p.id} className="py-3 space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <span className="text-sm font-extrabold break-words">{p.name}</span>
                      <span className={`text-xs font-semibold shrink-0 tabular-nums ${subtleText}`}>
                        Played {st.totalPlayed} ({st.doubles}D / {st.singles}S) · Out {st.timesOut}
                      </span>
                    </div>
                    {totalEvents > 0 && (
                      <div className="hidden md:flex h-1.5 rounded-full overflow-hidden bg-slate-500/15 gap-px">
                        {st.doubles > 0 && (
                          <div
                            title={`${st.doubles} Doubles`}
                            style={{
                              width: `${(st.doubles / totalEvents) * 100}%`,
                              backgroundColor: isDarkMode ? theme.accent400 : theme.dark900
                            }}
                          />
                        )}
                        {st.singles > 0 && (
                          <div
                            title={`${st.singles} Singles`}
                            className="bg-sky-500"
                            style={{ width: `${(st.singles / totalEvents) * 100}%` }}
                          />
                        )}
                        {st.timesOut > 0 && (
                          <div
                            title={`${st.timesOut} Out`}
                            className="bg-slate-400/50"
                            style={{ width: `${(st.timesOut / totalEvents) * 100}%` }}
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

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
    </>
  );
}
