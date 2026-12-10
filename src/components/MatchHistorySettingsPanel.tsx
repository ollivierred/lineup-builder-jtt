import { useEffect, useMemo, useState } from 'react';
import type {
  AppState,
  AppTheme,
  HomeAway,
  MatchHistoryEntry,
  MatchHistoryPlayerEntry,
  Team,
  UiStyles
} from '../types';
import { getDeletedMatchDaysLeft, uid } from '../utils/storage';
import { computePlayerStats, computeSeasonRecord } from '../utils/teamHelpers';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  History,
  Plus,
  RotateCcw,
  Search,
  Trash,
  X
} from './Icons';
import { MatchDatePicker } from './MatchDatePicker';

interface MatchHistorySettingsPanelProps {
  appState: AppState;
  activeTeam: Team;
  updateActiveTeam: (updater: (t: Team) => Team) => void;
  selectTeam: (teamId: string) => void;
  isViewOnlyMode: boolean;
  onUpdateMatch: (updated: MatchHistoryEntry) => void;
  onAddPastMatch: (entry: MatchHistoryEntry, position: 'top' | 'bottom') => void;
  onDeleteMatch: (matchId: string) => void;
  onRestoreDeletedMatch: (matchId: string) => void;
  onPermanentlyDeleteMatch: (matchId: string) => void;
  onEmptyDeletedMatches: () => void;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

type HistorySubView = 'matches' | 'stats';

interface DraftSlot {
  key: string;
  playerId: string;
  format: 'Doubles' | 'Singles' | 'Mixed';
  court: string;
}

const COURT_PRESETS: Record<'Doubles' | 'Singles' | 'Mixed', string[]> = {
  Doubles: ['#1 Doubles', '#2 Doubles', '#3 Doubles', '#4 Doubles'],
  Singles: ['#1 Singles', '#2 Singles', '#3 Singles', '#4 Singles'],
  Mixed: ['#1 Mixed', '#2 Mixed']
};

const ALL_PRESET_COURTS = new Set([
  ...COURT_PRESETS.Doubles,
  ...COURT_PRESETS.Singles,
  ...COURT_PRESETS.Mixed
]);

function normalizeFormat(raw?: string): 'Doubles' | 'Singles' | 'Mixed' {
  if (raw === 'Singles') return 'Singles';
  if (raw === 'Mixed') return 'Mixed';
  return 'Doubles';
}

function formatShortTag(fmt: string): string {
  if (fmt === 'Singles') return 'S';
  if (fmt === 'Mixed') return 'Mx';
  return 'D';
}

function inferResultFromScore(scoreText: string): '' | 'W' | 'L' | 'T' | null {
  const m = scoreText.trim().match(/^(\d+)\s*[-–]\s*(\d+)$/);
  if (!m) return null;
  const ours = parseInt(m[1], 10);
  const theirs = parseInt(m[2], 10);
  if (ours > theirs) return 'W';
  if (ours < theirs) return 'L';
  return 'T';
}

function formatResultPill(
  result: '' | 'W' | 'L' | 'T',
  scoreSummary: string,
  isDarkMode: boolean
): { label: string; className: string } {
  const scoreSuffix = scoreSummary ? ` ${scoreSummary}` : '';
  if (result === 'W') {
    return {
      label: `W${scoreSuffix}`,
      className: isDarkMode
        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
        : 'bg-emerald-100 text-emerald-800 border-emerald-200'
    };
  }
  if (result === 'L') {
    return {
      label: `L${scoreSuffix}`,
      className: isDarkMode
        ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
        : 'bg-rose-100 text-rose-700 border-rose-200'
    };
  }
  if (result === 'T') {
    return {
      label: `T${scoreSuffix}`,
      className: isDarkMode
        ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
        : 'bg-amber-100 text-amber-800 border-amber-200'
    };
  }
  return {
    label: scoreSummary || 'No Score',
    className: isDarkMode
      ? 'bg-slate-800 text-slate-300 border-slate-700'
      : 'bg-slate-100 text-slate-600 border-slate-200'
  };
}

export function MatchHistorySettingsPanel({
  appState,
  activeTeam,
  updateActiveTeam,
  selectTeam,
  isViewOnlyMode,
  onUpdateMatch,
  onAddPastMatch,
  onDeleteMatch,
  onRestoreDeletedMatch,
  onPermanentlyDeleteMatch,
  onEmptyDeletedMatches,
  showToast,
  isDarkMode,
  theme,
  ui
}: MatchHistorySettingsPanelProps) {
  const { cardSurface, mutedSurface, inputSurface, subtleText, dividerClass, segmentedTrack, segmentedTabProps, btnProps } = ui;

  const groupCardBg = `border shadow-sm ${cardSurface}`;
  const rowMetaTone = subtleText;

  const [subView, setSubView] = useState<HistorySubView>('matches');
  const [filterPlayerId, setFilterPlayerId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedMatchIds, setExpandedMatchIds] = useState<Record<string, boolean>>({});
  const [isTrashOpen, setIsTrashOpen] = useState(false);

  // Inline in-depth editor state (null = list view)
  const [editorMode, setEditorMode] = useState<'add' | 'edit' | null>(null);
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);
  const [draftDate, setDraftDate] = useState('');
  const [draftOpponent, setDraftOpponent] = useState('');
  const [draftHomeAway, setDraftHomeAway] = useState<HomeAway>('Home');
  const [draftResult, setDraftResult] = useState<'' | 'W' | 'L' | 'T'>('');
  const [draftScore, setDraftScore] = useState('');
  const [draftPosition, setDraftPosition] = useState<'top' | 'bottom'>('top');
  const [draftSlots, setDraftSlots] = useState<DraftSlot[]>([]);
  const [draftAvailableIds, setDraftAvailableIds] = useState<string[]>([]);
  const [customCourtKeys, setCustomCourtKeys] = useState<Record<string, boolean>>({});
  const [confirmDeleteInEditor, setConfirmDeleteInEditor] = useState(false);

  // Reset inline states cleanly whenever team switches
  useEffect(() => {
    setEditorMode(null);
    setEditingMatchId(null);
    setFilterPlayerId(null);
    setSearchQuery('');
    setExpandedMatchIds({});
    setConfirmDeleteInEditor(false);
  }, [activeTeam.id]);

  const activeIdx = Math.max(
    0,
    appState.teams.findIndex((t) => t.id === activeTeam.id)
  );

  const cycleTeam = (delta: -1 | 1) => {
    if (appState.teams.length < 2) return;
    const nextIdx = (activeIdx + delta + appState.teams.length) % appState.teams.length;
    selectTeam(appState.teams[nextIdx].id);
  };

  const seasonRecord = useMemo(() => computeSeasonRecord(activeTeam), [activeTeam]);
  const playerStats = useMemo(() => computePlayerStats(activeTeam), [activeTeam]);
  const playerMap = useMemo(() => {
    const map = new Map<string, Team['players'][number]>();
    activeTeam.players.forEach((p) => map.set(p.id, p));
    return map;
  }, [activeTeam.players]);

  const recordText =
    seasonRecord.total === 0
      ? 'No matches logged'
      : `${seasonRecord.wins}-${seasonRecord.losses}${seasonRecord.ties > 0 ? `-${seasonRecord.ties}` : ''} · ${seasonRecord.total} logged`;

  const deletedMatches = activeTeam.deletedHistory || [];

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeTeam.history.filter((m) => {
      if (q) {
        const opp = (m.opponent || '').toLowerCase();
        const dt = (m.date || '').toLowerCase();
        const score = (m.scoreSummary || '').toLowerCase();
        if (!opp.includes(q) && !dt.includes(q) && !score.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [activeTeam.history, searchQuery]);

  const filteredPlayer = filterPlayerId ? playerMap.get(filterPlayerId) || null : null;

  const openAddEditor = () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    setEditorMode('add');
    setEditingMatchId(null);
    setDraftDate('');
    setDraftOpponent('');
    setDraftHomeAway('Home');
    setDraftResult('');
    setDraftScore('');
    setDraftPosition(activeTeam.history.length > 0 ? 'bottom' : 'top');
    setDraftSlots([]);
    setDraftAvailableIds([]);
    setCustomCourtKeys({});
    setConfirmDeleteInEditor(false);
  };

  const openEditEditor = (match: MatchHistoryEntry) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const nextSlots: DraftSlot[] = (match.entries || []).map((entry, idx) => ({
      key: `${entry.playerId}-${idx}-${uid('s')}`,
      playerId: entry.playerId,
      format: normalizeFormat(entry.format),
      court: entry.court || ''
    }));
    const nextCustom: Record<string, boolean> = {};
    nextSlots.forEach((s) => {
      if (s.court && !ALL_PRESET_COURTS.has(s.court)) {
        nextCustom[s.key] = true;
      }
    });
    const playedIds = new Set(nextSlots.map((s) => s.playerId));
    const availSet = new Set<string>(match.availablePlayerIds || []);
    playedIds.forEach((id) => availSet.add(id));

    setEditorMode('edit');
    setEditingMatchId(match.id);
    setDraftDate(match.date || '');
    setDraftOpponent(match.opponent || '');
    setDraftHomeAway(match.homeAway || 'Home');
    setDraftResult(match.result || '');
    setDraftScore(match.scoreSummary || '');
    setDraftSlots(nextSlots);
    setDraftAvailableIds(Array.from(availSet));
    setCustomCourtKeys(nextCustom);
    setConfirmDeleteInEditor(false);
  };

  const closeEditor = () => {
    setEditorMode(null);
    setEditingMatchId(null);
    setConfirmDeleteInEditor(false);
  };

  const handleScoreChange = (val: string) => {
    setDraftScore(val);
    const inferred = inferResultFromScore(val);
    if (inferred) setDraftResult(inferred);
  };

  const togglePrimaryPlayerFormat = (playerId: string, fmt: 'Doubles' | 'Singles' | 'Mixed') => {
    setDraftSlots((prev) => {
      const existingForPlayer = prev.filter((s) => s.playerId === playerId);
      if (existingForPlayer.length === 1 && existingForPlayer[0].format === fmt) {
        // Uncheck single slot -> player did not play
        return prev.filter((s) => s.playerId !== playerId);
      }
      if (existingForPlayer.length >= 1) {
        // Update first slot's format and clear incompatible preset court
        const firstKey = existingForPlayer[0].key;
        return prev.map((s) => {
          if (s.key !== firstKey) return s;
          const keepCourt = !s.court || COURT_PRESETS[fmt].includes(s.court) || Boolean(customCourtKeys[s.key]);
          return { ...s, format: fmt, court: keepCourt ? s.court : '' };
        });
      }
      // Add new primary slot
      const newKey = `${playerId}-${uid('s')}`;
      return [...prev, { key: newKey, playerId, format: fmt, court: '' }];
    });
    setDraftAvailableIds((prev) => (prev.includes(playerId) ? prev : [...prev, playerId]));
  };

  const addExtraSlotForPlayer = (playerId: string) => {
    const existing = draftSlots.filter((s) => s.playerId === playerId);
    const defaultFmt: 'Doubles' | 'Singles' | 'Mixed' =
      existing.length > 0 && existing[0].format === 'Doubles' ? 'Singles' : 'Doubles';
    const newKey = `${playerId}-${uid('s')}`;
    setDraftSlots((prev) => [...prev, { key: newKey, playerId, format: defaultFmt, court: '' }]);
    setDraftAvailableIds((prev) => (prev.includes(playerId) ? prev : [...prev, playerId]));
  };

  const removeSlotByKey = (slotKey: string) => {
    setDraftSlots((prev) => prev.filter((s) => s.key !== slotKey));
    setCustomCourtKeys((prev) => {
      if (!prev[slotKey]) return prev;
      const next = { ...prev };
      delete next[slotKey];
      return next;
    });
  };

  const updateSlotFormat = (slotKey: string, fmt: 'Doubles' | 'Singles' | 'Mixed') => {
    setDraftSlots((prev) =>
      prev.map((s) => {
        if (s.key !== slotKey) return s;
        const keepCourt = !s.court || COURT_PRESETS[fmt].includes(s.court) || Boolean(customCourtKeys[slotKey]);
        return { ...s, format: fmt, court: keepCourt ? s.court : '' };
      })
    );
  };

  const updateSlotCourt = (slotKey: string, court: string) => {
    setDraftSlots((prev) => prev.map((s) => (s.key === slotKey ? { ...s, court } : s)));
  };

  const toggleAvailableNotPlayed = (playerId: string) => {
    setDraftAvailableIds((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId]
    );
  };

  const handleSaveEditor = () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const cleanedEntries: MatchHistoryPlayerEntry[] = draftSlots.map((s) => {
      const trimmedCourt = s.court.trim();
      return trimmedCourt
        ? { playerId: s.playerId, format: s.format, court: trimmedCourt }
        : { playerId: s.playerId, format: s.format };
    });
    const playedSet = new Set(cleanedEntries.map((e) => e.playerId));
    const mergedAvail = Array.from(new Set([...draftAvailableIds, ...playedSet]));

    const entryPayload: MatchHistoryEntry = {
      id: editorMode === 'edit' && editingMatchId ? editingMatchId : uid('hist'),
      date: draftDate.trim() || 'Match Day',
      opponent: draftOpponent.trim() || 'Opponent',
      homeAway: draftHomeAway,
      result: draftResult,
      scoreSummary: draftScore.trim(),
      entries: cleanedEntries,
      availablePlayerIds: mergedAvail
    };

    if (editorMode === 'edit' && editingMatchId) {
      onUpdateMatch(entryPayload);
    } else {
      onAddPastMatch(entryPayload, draftPosition);
    }
    closeEditor();
  };

  const moveMatch = (matchId: string, direction: -1 | 1) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const idx = activeTeam.history.findIndex((m) => m.id === matchId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= activeTeam.history.length) return;
    updateActiveTeam((t) => {
      const next = [...t.history];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return { ...t, history: next };
    });
    showToast('Match order updated');
  };

  // RENDER: IN-DEPTH MATCH EDITOR
  if (editorMode) {
    const playedPlayerIds = new Set(draftSlots.map((s) => s.playerId));
    const satOutAvailCount = activeTeam.players.filter(
      (p) => !playedPlayerIds.has(p.id) && draftAvailableIds.includes(p.id)
    ).length;
    const unlistedSlots = draftSlots.filter((s) => !playerMap.has(s.playerId));

    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Editor Sub-Header */}
        <div
          className={`px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 border-b ${
            isDarkMode ? 'border-slate-800 bg-slate-900/50' : 'border-slate-200/80 bg-white/70'
          }`}
        >
          <button
            type="button"
            onClick={closeEditor}
            {...btnProps('secondary', 'sm')}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div className="text-sm font-extrabold truncate">
              {editorMode === 'edit' ? 'Edit Match' : 'Add Past Match'}
            </div>
            <div className={`text-[11px] font-medium truncate ${rowMetaTone}`}>{activeTeam.name}</div>
          </div>
          {editorMode === 'edit' && editingMatchId ? (
            confirmDeleteInEditor ? (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onDeleteMatch(editingMatchId);
                    closeEditor();
                  }}
                  {...btnProps('destructive', 'sm')}
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteInEditor(false)}
                  {...btnProps('secondary', 'icon')}
                  aria-label="Cancel delete"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteInEditor(true)}
                aria-label="Delete match"
                {...btnProps('destructive', 'icon')}
              >
                <Trash className="w-4 h-4" />
              </button>
            )
          ) : (
            <div className="w-9 shrink-0" />
          )}
        </div>

        {/* Editor Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-3.5 space-y-3.5">
          {/* Match Details Card */}
          <div className={`rounded-2xl p-3.5 space-y-3 ${groupCardBg}`}>
            <div className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
              Match Details
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={`text-xs font-bold block ${rowMetaTone}`}>Match Date</label>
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
                <label className={`text-xs font-bold block mb-1.5 ${rowMetaTone}`} htmlFor="mh-opponent-input">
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className={`text-xs font-bold mb-1.5 ${rowMetaTone}`}>Site</div>
                <div className={`p-1 rounded-xl grid grid-cols-2 gap-1 ${segmentedTrack}`}>
                  {(['Home', 'Away'] as const).map((ha) => (
                    <button
                      key={ha}
                      type="button"
                      onClick={() => setDraftHomeAway(ha)}
                      {...segmentedTabProps(draftHomeAway === ha, 'py-1.5 text-xs font-extrabold')}
                    >
                      {ha}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className={`text-xs font-bold block mb-1.5 ${rowMetaTone}`} htmlFor="mh-score-input">
                  Game Score (e.g. 28-23)
                </label>
                <input
                  id="mh-score-input"
                  type="text"
                  inputMode="text"
                  value={draftScore}
                  onChange={(e) => handleScoreChange(e.target.value)}
                  placeholder="28-23"
                  className={`h-[40px] w-full px-3 rounded-xl border text-base sm:text-sm font-semibold tabular-nums ${inputSurface}`}
                />
              </div>
            </div>

            <div>
              <div className={`text-xs font-bold mb-1.5 ${rowMetaTone}`}>Match Result</div>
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
                    {...segmentedTabProps(draftResult === val, 'py-1.5 text-xs font-extrabold')}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {editorMode === 'add' && activeTeam.history.length > 0 && (
              <div>
                <div className={`text-xs font-bold mb-1.5 ${rowMetaTone}`}>Insert Position</div>
                <div className={`p-1 rounded-xl grid grid-cols-2 gap-1 ${segmentedTrack}`}>
                  <button
                    type="button"
                    onClick={() => setDraftPosition('top')}
                    {...segmentedTabProps(draftPosition === 'top', 'py-1.5 text-xs font-extrabold')}
                  >
                    Top (Newest)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftPosition('bottom')}
                    {...segmentedTabProps(draftPosition === 'bottom', 'py-1.5 text-xs font-extrabold')}
                  >
                    Bottom (Older)
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Roster & Court Assignments Card */}
          <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
            <div className={`px-3.5 py-3 border-b flex items-center justify-between gap-2 ${isDarkMode ? 'border-slate-800' : 'border-slate-200/80'}`}>
              <div className="min-w-0">
                <div className="text-xs font-extrabold uppercase tracking-wider">
                  Lineup, Courts &amp; Attendance
                </div>
                <div className={`text-[11px] font-medium tabular-nums mt-0.5 ${rowMetaTone}`}>
                  {playedPlayerIds.size} played · {draftSlots.length} {draftSlots.length === 1 ? 'slot' : 'slots'}
                  {satOutAvailCount > 0 ? ` · ${satOutAvailCount} sat out (avail)` : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {draftSlots.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftSlots([]);
                      setCustomCourtKeys({});
                    }}
                    className={`text-[11px] font-bold px-2 py-1 rounded-lg transition ${
                      isDarkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Clear Lineup
                  </button>
                )}
              </div>
            </div>

            {activeTeam.players.length === 0 ? (
              <div className={`p-5 text-center text-xs ${rowMetaTone}`}>
                No players on this team roster yet. Add players in Roster &amp; Contacts first.
              </div>
            ) : (
              <div className={`divide-y ${dividerClass}`}>
                {activeTeam.players.map((player) => {
                  const pSlots = draftSlots.filter((s) => s.playerId === player.id);
                  const isPlayed = pSlots.length > 0;
                  const isAvailSatOut = !isPlayed && draftAvailableIds.includes(player.id);

                  return (
                    <div key={player.id} className="px-3.5 py-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-1.5">
                          <span className="text-sm font-extrabold truncate">{player.name}</span>
                          {player.gender && (
                            <span className={`text-[11px] font-bold shrink-0 ${rowMetaTone}`}>
                              {player.gender}
                            </span>
                          )}
                          {pSlots.length > 1 && (
                            <span
                              className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shrink-0"
                              style={{
                                backgroundColor: isDarkMode ? 'rgba(190,242,100,0.16)' : theme.dark900,
                                color: theme.accent400
                              }}
                            >
                              {pSlots.length}×
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {(['Doubles', 'Singles', 'Mixed'] as const).map((fmt) => {
                            const active = pSlots.some((s) => s.format === fmt);
                            return (
                              <button
                                key={fmt}
                                type="button"
                                onClick={() => togglePrimaryPlayerFormat(player.id, fmt)}
                                aria-pressed={active}
                                title={`${fmt} for ${player.name}`}
                                className={`min-w-[34px] h-8 px-2 rounded-lg text-xs font-extrabold transition border ${
                                  active
                                    ? 'border-transparent shadow-sm'
                                    : isDarkMode
                                      ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                                style={
                                  active
                                    ? isDarkMode
                                      ? { backgroundColor: theme.accent400, color: theme.accentText }
                                      : { backgroundColor: theme.dark900, color: theme.accent400 }
                                    : undefined
                                }
                              >
                                {formatShortTag(fmt)}
                              </button>
                            );
                          })}
                          {isPlayed && (
                            <button
                              type="button"
                              onClick={() => addExtraSlotForPlayer(player.id)}
                              title={`Add another court slot for ${player.name}`}
                              aria-label={`Add another court slot for ${player.name}`}
                              className={`h-8 px-2 rounded-lg text-xs font-extrabold border inline-flex items-center gap-0.5 transition ${
                                isDarkMode
                                  ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Slot court/format detail rows when played */}
                      {isPlayed ? (
                        <div className="space-y-1.5 pl-1">
                          {pSlots.map((slot, sIdx) => {
                            const presets = COURT_PRESETS[slot.format];
                            const isCustom = Boolean(customCourtKeys[slot.key]);
                            const selectVal = isCustom
                              ? '__custom__'
                              : presets.includes(slot.court)
                                ? slot.court
                                : '';

                            return (
                              <div
                                key={slot.key}
                                className={`rounded-xl p-2 flex flex-wrap items-center gap-1.5 ${mutedSurface}`}
                              >
                                <span className={`text-[11px] font-bold px-1 shrink-0 ${rowMetaTone}`}>
                                  {pSlots.length > 1 ? `Slot ${sIdx + 1}` : 'Court'}
                                </span>

                                {/* Format Select */}
                                <div className="relative shrink-0">
                                  <select
                                    aria-label={`Format for ${player.name} slot ${sIdx + 1}`}
                                    value={slot.format}
                                    onChange={(e) =>
                                      updateSlotFormat(slot.key, normalizeFormat(e.target.value))
                                    }
                                    className={`appearance-none h-8 pl-2.5 pr-6 rounded-lg border text-xs font-bold ${inputSurface}`}
                                  >
                                    <option value="Doubles">Doubles</option>
                                    <option value="Singles">Singles</option>
                                    <option value="Mixed">Mixed</option>
                                  </select>
                                  <ChevronDown className="w-3 h-3 text-slate-500 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
                                </div>

                                {/* Court Label Preset or Custom */}
                                {!isCustom ? (
                                  <div className="relative flex-1 min-w-[120px]">
                                    <select
                                      aria-label={`Court label for ${player.name} slot ${sIdx + 1}`}
                                      value={selectVal}
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        if (v === '__custom__') {
                                          setCustomCourtKeys((prev) => ({ ...prev, [slot.key]: true }));
                                        } else {
                                          updateSlotCourt(slot.key, v);
                                        }
                                      }}
                                      className={`appearance-none h-8 w-full pl-2.5 pr-6 rounded-lg border text-xs font-semibold ${inputSurface}`}
                                    >
                                      <option value="">Any court (optional)</option>
                                      {presets.map((preset) => (
                                        <option key={preset} value={preset}>
                                          {preset}
                                        </option>
                                      ))}
                                      <option value="__custom__">Custom label...</option>
                                    </select>
                                    <ChevronDown className="w-3 h-3 text-slate-500 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1 flex-1 min-w-[130px]">
                                    <input
                                      type="text"
                                      value={slot.court}
                                      onChange={(e) => updateSlotCourt(slot.key, e.target.value)}
                                      placeholder="e.g. #1 Boys Dbl"
                                      aria-label={`Custom court label for ${player.name}`}
                                      className={`h-8 flex-1 min-w-0 px-2.5 rounded-lg border text-xs font-semibold ${inputSurface}`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCustomCourtKeys((prev) => {
                                          const next = { ...prev };
                                          delete next[slot.key];
                                          return next;
                                        });
                                        updateSlotCourt(slot.key, '');
                                      }}
                                      title="Back to presets"
                                      className={`text-[11px] font-bold px-1.5 ${rowMetaTone}`}
                                    >
                                      List
                                    </button>
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={() => removeSlotByKey(slot.key)}
                                  aria-label={`Remove slot for ${player.name}`}
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition ${
                                    isDarkMode
                                      ? 'text-slate-400 hover:bg-slate-800 hover:text-rose-400'
                                      : 'text-slate-500 hover:bg-slate-200/70 hover:text-rose-600'
                                  }`}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        /* Attendance status toggle when player did not play */
                        <div className="flex items-center justify-between gap-2 pl-1">
                          <span className={`text-[11px] font-medium ${rowMetaTone}`}>
                            {isAvailSatOut ? 'Was available (sat out)' : 'Did not play / absent'}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleAvailableNotPlayed(player.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                              isAvailSatOut
                                ? isDarkMode
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/35'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                                : isDarkMode
                                  ? 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                                  : 'bg-slate-50 text-slate-500 border-slate-200 hover:text-slate-700'
                            }`}
                          >
                            {isAvailSatOut ? 'Sat Out (Avail)' : 'Mark Available'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Unlisted / Former Roster Player Entries */}
          {unlistedSlots.length > 0 && (
            <div className={`rounded-2xl p-3.5 space-y-2 ${groupCardBg}`}>
              <div className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                Former / Unlisted Player Entries ({unlistedSlots.length})
              </div>
              <div className="space-y-1.5">
                {unlistedSlots.map((slot) => (
                  <div
                    key={slot.key}
                    className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs ${mutedSurface}`}
                  >
                    <div className="min-w-0 truncate font-semibold">
                      Unlisted player · {slot.format}
                      {slot.court ? ` (${slot.court})` : ''}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSlotByKey(slot.key)}
                      className="text-rose-500 font-bold shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Save Footer */}
        <div
          className={`px-3.5 pt-2.5 pb-[calc(0.75rem+max(0.75rem,env(safe-area-inset-bottom)))] border-t flex items-center gap-2 shrink-0 ${
            isDarkMode ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200/80 bg-white/95'
          }`}
        >
          <button type="button" onClick={closeEditor} {...btnProps('secondary', 'md', 'flex-1')}>
            Cancel
          </button>
          <button type="button" onClick={handleSaveEditor} {...btnProps('primary', 'md', 'flex-[2]')}>
            {editorMode === 'edit' ? 'Save Changes' : 'Add Match'}
          </button>
        </div>
      </div>
    );
  }

  // RENDER: MAIN LIST / PLAYER STATS VIEW
  return (
    <div className="p-3.5 flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* Team Switcher Bar */}
      {appState.teams.length > 1 && (
        <div className={`rounded-2xl px-2 py-1.5 flex items-center gap-2 shrink-0 ${groupCardBg}`}>
          <button
            type="button"
            onClick={() => cycleTeam(-1)}
            aria-label="Previous team"
            {...btnProps('secondary', 'icon')}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex-1 min-w-0 text-center px-1">
            <div className="text-base sm:text-sm font-extrabold truncate">{activeTeam.name}</div>
            <div className={`text-[11px] font-medium tabular-nums truncate ${rowMetaTone}`}>
              {recordText} · Team {activeIdx + 1} of {appState.teams.length}
            </div>
          </div>
          <button
            type="button"
            onClick={() => cycleTeam(1)}
            aria-label="Next team"
            {...btnProps('secondary', 'icon')}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-View Switcher + Add Past Match Button */}
      <div className="flex items-center gap-2 shrink-0">
        <div className={`p-1 rounded-xl grid grid-cols-2 gap-1 flex-1 ${segmentedTrack}`}>
          <button
            type="button"
            onClick={() => setSubView('matches')}
            {...segmentedTabProps(subView === 'matches', 'py-1.5 text-xs font-extrabold')}
          >
            Matches ({activeTeam.history.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('stats')}
            {...segmentedTabProps(subView === 'stats', 'py-1.5 text-xs font-extrabold')}
          >
            Player Stats
          </button>
        </div>
        <button
          type="button"
          onClick={openAddEditor}
          {...btnProps('primary', 'sm', 'shrink-0 h-9')}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add</span>
        </button>
      </div>

      {/* Scrollable Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3 pb-[calc(1rem+max(1.25rem,env(safe-area-inset-bottom)))]">
        {/* Season Summary Strip */}
        <div className="grid grid-cols-4 gap-2">
          {[
            { label: 'Wins', value: seasonRecord.wins, tone: isDarkMode ? 'text-emerald-400' : 'text-emerald-700' },
            { label: 'Losses', value: seasonRecord.losses, tone: isDarkMode ? 'text-rose-400' : 'text-rose-700' },
            { label: 'Ties', value: seasonRecord.ties, tone: isDarkMode ? 'text-amber-400' : 'text-amber-700' },
            { label: 'Logged', value: seasonRecord.total, tone: '' }
          ].map((stat) => (
            <div key={stat.label} className={`rounded-2xl px-2 py-2.5 text-center ${groupCardBg}`}>
              <div className={`text-lg font-extrabold leading-tight tabular-nums ${stat.tone}`}>
                {stat.value}
              </div>
              <div className={`text-[10px] font-bold uppercase tracking-wider mt-0.5 ${rowMetaTone}`}>
                {stat.label}
              </div>
            </div>
          ))}
        </div>

        {/* MATCHES SUB-VIEW */}
        {subView === 'matches' && (
          <>
            {/* Player Filter Banner */}
            {filteredPlayer && (
              <div
                className={`rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 border ${
                  isDarkMode
                    ? 'bg-slate-900 border-lime-400/40'
                    : 'bg-lime-50/80 border-slate-300'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold truncate">
                    Player Filter: {filteredPlayer.name}
                  </div>
                  <div className={`text-[11px] font-medium tabular-nums ${rowMetaTone}`}>
                    {playerStats[filteredPlayer.id]?.totalPlayed || 0} slots played ·{' '}
                    {playerStats[filteredPlayer.id]?.timesOut || 0} sat out
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFilterPlayerId(null)}
                  {...btnProps('secondary', 'sm', 'shrink-0')}
                >
                  Clear
                </button>
              </div>
            )}

            {/* Quick Search (when 4+ matches exist) */}
            {activeTeam.history.length >= 4 && (
              <div className="relative">
                <Search className={`w-4 h-4 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${rowMetaTone}`} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by opponent, date, or score..."
                  aria-label="Filter match history"
                  className={`w-full h-10 pl-9 pr-8 rounded-xl border text-sm font-medium ${inputSurface}`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className={`absolute right-2.5 top-1/2 -translate-y-1/2 ${rowMetaTone}`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {/* Match List */}
            {activeTeam.history.length === 0 ? (
              <div className={`rounded-2xl p-6 text-center space-y-2.5 ${groupCardBg}`}>
                <History className={`w-7 h-7 mx-auto ${rowMetaTone}`} />
                <div className="text-sm font-extrabold">No Matches Logged Yet</div>
                <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
                  Matches you log from Matchday or Reset appear here. You can also add past matches manually.
                </p>
                <button type="button" onClick={openAddEditor} {...btnProps('primary', 'sm')}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Past Match</span>
                </button>
              </div>
            ) : filteredMatches.length === 0 ? (
              <div className={`rounded-2xl p-5 text-center text-xs ${groupCardBg} ${rowMetaTone}`}>
                No matches found for &ldquo;{searchQuery}&rdquo;.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredMatches.map((match) => {
                  const actualIdx = activeTeam.history.findIndex((m) => m.id === match.id);
                  const pill = formatResultPill(match.result, match.scoreSummary, isDarkMode);
                  const entries = match.entries || [];
                  const playedIds = new Set(entries.map((e) => e.playerId));
                  const availNotPlayed = (match.availablePlayerIds || [])
                    .filter((id) => !playedIds.has(id))
                    .map((id) => playerMap.get(id)?.name)
                    .filter((n): n is string => Boolean(n));
                  const isExpanded = Boolean(expandedMatchIds[match.id]) || Boolean(filterPlayerId);

                  // Group entries by player for clean display
                  const entriesByPlayer: Array<{
                    playerId: string;
                    name: string;
                    slots: MatchHistoryPlayerEntry[];
                  }> = [];
                  const seenPlayers = new Map<string, number>();
                  entries.forEach((entry) => {
                    const existingPos = seenPlayers.get(entry.playerId);
                    if (existingPos !== undefined) {
                      entriesByPlayer[existingPos].slots.push(entry);
                    } else {
                      seenPlayers.set(entry.playerId, entriesByPlayer.length);
                      entriesByPlayer.push({
                        playerId: entry.playerId,
                        name: playerMap.get(entry.playerId)?.name || 'Former Player',
                        slots: [entry]
                      });
                    }
                  });

                  const filteredPlayerSlots = filterPlayerId
                    ? entries.filter((e) => e.playerId === filterPlayerId)
                    : null;
                  const filteredPlayerWasAvail =
                    filterPlayerId &&
                    (match.availablePlayerIds || []).includes(filterPlayerId);

                  return (
                    <div key={match.id} className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
                      {/* Match Card Top Summary */}
                      <div className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-xs font-extrabold border tabular-nums shrink-0 ${pill.className}`}
                              >
                                {pill.label}
                              </span>
                              <span className="text-sm font-extrabold truncate">
                                vs {match.opponent || 'Opponent'}
                              </span>
                            </div>
                            <div className={`text-xs font-medium mt-1 flex items-center gap-1.5 flex-wrap ${rowMetaTone}`}>
                              <span>{match.date || 'Match Day'}</span>
                              <span>·</span>
                              <span>{match.homeAway || 'Home'}</span>
                              <span>·</span>
                              <span className="tabular-nums">
                                {playedIds.size} played
                                {entries.length !== playedIds.size ? ` (${entries.length} slots)` : ''}
                              </span>
                            </div>
                          </div>

                          {/* Reorder Arrows (only when not searching) */}
                          {!searchQuery.trim() && activeTeam.history.length > 1 && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={actualIdx <= 0}
                                onClick={() => moveMatch(match.id, -1)}
                                aria-label={`Move match vs ${match.opponent || 'Opponent'} up`}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center border transition disabled:opacity-30 ${
                                  isDarkMode
                                    ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                                    : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                <ChevronDown className="w-3.5 h-3.5 rotate-180" />
                              </button>
                              <button
                                type="button"
                                disabled={actualIdx >= activeTeam.history.length - 1}
                                onClick={() => moveMatch(match.id, 1)}
                                aria-label={`Move match vs ${match.opponent || 'Opponent'} down`}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center border transition disabled:opacity-30 ${
                                  isDarkMode
                                    ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                                    : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Player-specific badge when Player Filter is active */}
                        {filteredPlayer && filteredPlayerSlots && (
                          <div className={`rounded-xl px-2.5 py-1.5 text-xs font-bold ${mutedSurface}`}>
                            {filteredPlayerSlots.length > 0 ? (
                              <span>
                                {filteredPlayer.name}:{' '}
                                {filteredPlayerSlots
                                  .map((s) => (s.court ? `${s.format} (${s.court})` : s.format))
                                  .join(' + ')}
                              </span>
                            ) : (
                              <span className={rowMetaTone}>
                                {filteredPlayer.name}:{' '}
                                {filteredPlayerWasAvail ? 'Sat out (was available)' : 'Did not play'}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Expandable In-Depth Breakdown */}
                        {isExpanded && (
                          <div className={`pt-2 border-t space-y-2 ${isDarkMode ? 'border-slate-800' : 'border-slate-200/80'}`}>
                            {entriesByPlayer.length === 0 ? (
                              <div className={`text-xs ${rowMetaTone}`}>
                                No players assigned to this match yet. Tap Edit to add lineup details.
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <div className={`text-[10px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                                  Lineup ({entriesByPlayer.length})
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {entriesByPlayer.map(({ playerId, name, slots }) => {
                                    const isHighlighted = filterPlayerId === playerId;
                                    const slotText = slots
                                      .map((s) => (s.court ? s.court : formatShortTag(s.format)))
                                      .join(' + ');
                                    return (
                                      <span
                                        key={playerId}
                                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border ${
                                          isHighlighted
                                            ? 'border-transparent font-extrabold'
                                            : isDarkMode
                                              ? 'bg-slate-900 border-slate-700/80 text-slate-200'
                                              : 'bg-slate-50 border-slate-200 text-slate-800'
                                        }`}
                                        style={
                                          isHighlighted
                                            ? isDarkMode
                                              ? { backgroundColor: theme.accent400, color: theme.accentText }
                                              : { backgroundColor: theme.dark900, color: theme.accent400 }
                                            : undefined
                                        }
                                      >
                                        <span>{name}</span>
                                        <span className={isHighlighted ? 'opacity-90' : rowMetaTone}>
                                          · {slotText}
                                        </span>
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {availNotPlayed.length > 0 && (
                              <div className={`text-[11px] leading-relaxed ${rowMetaTone}`}>
                                <span className="font-bold">Sat out (available):</span>{' '}
                                {availNotPlayed.join(', ')}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Card Action Footer */}
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedMatchIds((prev) => ({
                                ...prev,
                                [match.id]: !prev[match.id]
                              }))
                            }
                            className={`text-xs font-bold inline-flex items-center gap-1 ${rowMetaTone}`}
                          >
                            <span>{isExpanded ? 'Hide Details' : 'View Lineup'}</span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                            />
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditEditor(match)}
                              {...btnProps('secondary', 'sm')}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteMatch(match.id)}
                              aria-label={`Delete match vs ${match.opponent || 'Opponent'}`}
                              {...btnProps('destructive', 'icon')}
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Recently Deleted (Trash) */}
            {deletedMatches.length > 0 && (
              <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
                <button
                  type="button"
                  onClick={() => setIsTrashOpen((v) => !v)}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Trash className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    <span className="text-xs font-extrabold truncate">
                      Recently Deleted ({deletedMatches.length})
                    </span>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform ${rowMetaTone} ${
                      isTrashOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isTrashOpen && (
                  <div className={`border-t divide-y ${isDarkMode ? 'border-slate-800' : 'border-slate-200/80'} ${dividerClass}`}>
                    {deletedMatches.map((dm) => {
                      const daysLeft = getDeletedMatchDaysLeft(dm.deletedAt);
                      return (
                        <div key={dm.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold truncate">
                              vs {dm.opponent || 'Opponent'}
                              {dm.result ? ` · ${dm.result}${dm.scoreSummary ? ` ${dm.scoreSummary}` : ''}` : ''}
                            </div>
                            <div className={`text-[11px] font-medium ${rowMetaTone}`}>
                              {dm.date || 'Match Day'} · {daysLeft}d left
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onRestoreDeletedMatch(dm.id)}
                              {...btnProps('secondary', 'sm')}
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Restore</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onPermanentlyDeleteMatch(dm.id)}
                              aria-label="Delete forever"
                              {...btnProps('destructive', 'icon')}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    <div className="px-3.5 py-2 flex justify-end">
                      <button
                        type="button"
                        onClick={onEmptyDeletedMatches}
                        className="text-xs font-bold text-rose-500 hover:underline"
                      >
                        Empty Trash
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* PLAYER STATS SUB-VIEW */}
        {subView === 'stats' && (
          <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
            <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 ${isDarkMode ? 'border-slate-800' : 'border-slate-200/80'}`}>
              <span className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                Season Participation
              </span>
              <span className={`text-[11px] font-medium ${rowMetaTone}`}>Tap player to view matches</span>
            </div>

            {activeTeam.players.length === 0 ? (
              <div className={`p-5 text-center text-xs ${rowMetaTone}`}>
                No players on this team roster yet.
              </div>
            ) : (
              <div className={`divide-y ${dividerClass}`}>
                {/* Column Header */}
                <div className={`px-3.5 py-2 grid grid-cols-[1fr_repeat(5,34px)] items-center gap-1 text-[10px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  <span>Player</span>
                  <span className="text-center">GP</span>
                  <span className="text-center">D</span>
                  <span className="text-center">S</span>
                  <span className="text-center">Mx</span>
                  <span className="text-center">Out</span>
                </div>

                {activeTeam.players.map((p) => {
                  const s = playerStats[p.id] || {
                    totalPlayed: 0,
                    doubles: 0,
                    singles: 0,
                    mixed: 0,
                    timesOut: 0
                  };
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setFilterPlayerId(p.id);
                        setSubView('matches');
                      }}
                      className={`w-full px-3.5 py-2.5 grid grid-cols-[1fr_repeat(5,34px)] items-center gap-1 text-left transition ${
                        isDarkMode ? 'hover:bg-slate-800/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-1.5 pr-1">
                        <span className="text-sm font-extrabold truncate">{p.name}</span>
                        {p.gender && (
                          <span className={`text-[11px] font-bold shrink-0 ${rowMetaTone}`}>{p.gender}</span>
                        )}
                      </div>
                      <span className="text-xs font-extrabold text-center tabular-nums">
                        {s.totalPlayed}
                      </span>
                      <span className={`text-xs font-semibold text-center tabular-nums ${rowMetaTone}`}>
                        {s.doubles}
                      </span>
                      <span className={`text-xs font-semibold text-center tabular-nums ${rowMetaTone}`}>
                        {s.singles}
                      </span>
                      <span className={`text-xs font-semibold text-center tabular-nums ${rowMetaTone}`}>
                        {s.mixed}
                      </span>
                      <span
                        className={`text-xs font-bold text-center tabular-nums ${
                          s.timesOut > 0
                            ? isDarkMode
                              ? 'text-amber-400'
                              : 'text-amber-700'
                            : rowMetaTone
                        }`}
                      >
                        {s.timesOut}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
