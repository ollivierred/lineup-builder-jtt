import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type {
  AppTheme,
  ArchivedSeason,
  HomeAway,
  MatchHistoryEntry,
  MatchHistoryPlayerEntry,
  PlayerStats,
  Team,
  UiStyles
} from '../../types';
import { pruneDeletedHistory, uid } from '../../utils/storage';
import {
  buildSeasonWrapUpText,
  computeSeasonRecord,
  formatArchivedSeasonDate,
  formatLoggedAttribution,
  getDefaultSeasonLabel,
  getMergedArchivedSeasons,
  isTeamInOffseason,
  isTeamInPracticeMode
} from '../../utils/teamHelpers';
import {
  Archive,
  Check,
  ChevronRight,
  Copy,
  Plus,
  Sparkles,
  Trash,
  Upload,
  X
} from '../Icons';
import { MatchHistoryArchivedSeasonView } from '../history/MatchHistoryArchivedSeasonView';
import { MatchHistoryDetailView } from '../history/MatchHistoryDetailView';
import { MatchHistoryEditDetailsView } from '../history/MatchHistoryEditDetailsView';
import { MatchHistoryEditLineupView } from '../history/MatchHistoryEditLineupView';
import type { HistoryDraftSlot } from '../history/MatchHistoryEditLineupView';
import { MatchHistoryPlayerDetailView } from '../history/MatchHistoryPlayerDetailView';
import type { InlinePlayerSlotEdit } from '../history/MatchHistoryPlayerDetailView';
import { MatchHistoryTrashView } from '../history/MatchHistoryTrashView';
import {
  ALL_PRESET_COURTS,
  COURT_PRESETS,
  cleanScoreDigits,
  formatResultText,
  normalizeFormat
} from '../history/matchHistoryHelpers';
import { EditMatchModal } from './EditMatchModal';
import { SwipeableHistoryRow } from './SwipeableHistoryRow';

const TennisLinkImportScreen = lazy(() =>
  import('../TennisLinkImportScreen').then((m) => ({ default: m.TennisLinkImportScreen }))
);

type HistoryScreen =
  | { type: 'overview' }
  | { type: 'detail'; matchId: string }
  | { type: 'edit-details'; matchId: string }
  | { type: 'edit-lineup'; matchId: string }
  | { type: 'player'; playerId: string }
  | { type: 'archived-season'; seasonId: string; initialScreen?: 'detail' | 'import' }
  | { type: 'import' }
  | { type: 'trash' };

interface ExportHistorySectionProps {
  activeTeam: Team;
  teams: Team[];
  updateActiveTeam: (updater: (t: Team) => Team) => void;
  playerStats: Record<string, PlayerStats>;
  loggedMatchByTeamId?: Record<string, MatchHistoryEntry>;
  currentUserUid?: string | null;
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
  onOpenArchiveSeason?: () => void;
  onCreateArchivedSeason?: (teamName: string, label: string) => ArchivedSeason | null;
  onUpdateArchivedSeason?: (updated: ArchivedSeason) => void;
  onDeleteArchivedSeason?: (seasonId: string) => void;
  workspaceArchivedSeasons?: ArchivedSeason[];
  copyPlainText: (text: string, label?: string) => void;
  isWorkspaceOwner: boolean;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function ExportHistorySection({
  activeTeam,
  teams,
  updateActiveTeam,
  playerStats,
  loggedMatchByTeamId,
  currentUserUid,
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
  onOpenArchiveSeason,
  onCreateArchivedSeason,
  onUpdateArchivedSeason,
  onDeleteArchivedSeason,
  workspaceArchivedSeasons,
  copyPlainText,
  isWorkspaceOwner,
  showToast,
  isDarkMode,
  theme,
  ui
}: ExportHistorySectionProps) {
  const { cardSurface, mutedSurface, inputSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;

  const groupCardBg = `border shadow-sm ${cardSurface}`;
  const rowMetaTone = subtleText;
  const rowInteractive = isDarkMode
    ? 'hover:bg-slate-800/60 active:bg-slate-800'
    : 'hover:bg-slate-50 active:bg-slate-100/80';

  const [screen, setScreen] = useState<HistoryScreen>({ type: 'overview' });
  const [openSwipeMatchId, setOpenSwipeMatchId] = useState<string | null>(null);
  const [isAddingPastMatch, setIsAddingPastMatch] = useState(false);

  // Detailed match / player / bulk-select state
  const [confirmRemoveMatchId, setConfirmRemoveMatchId] = useState<string | null>(null);
  const [inlinePlayerEdit, setInlinePlayerEdit] = useState<InlinePlayerSlotEdit | null>(null);
  const [isSelectingMatches, setIsSelectingMatches] = useState(false);
  const [selectedMatchIds, setSelectedMatchIds] = useState<string[]>([]);
  const [confirmBulkRemove, setConfirmBulkRemove] = useState(false);

  // Draft state for Edit Match Details screen
  const [draftDate, setDraftDate] = useState('');
  const [draftOpponent, setDraftOpponent] = useState('');
  const [draftHomeAway, setDraftHomeAway] = useState<HomeAway>('Home');
  const [draftResult, setDraftResult] = useState<'' | 'W' | 'L' | 'T'>('');
  const [draftScore, setDraftScore] = useState('');

  // Draft state for Edit Lineup & Courts screen
  const [draftSlots, setDraftSlots] = useState<HistoryDraftSlot[]>([]);
  const [draftAvailableIds, setDraftAvailableIds] = useState<string[]>([]);
  const [customCourtKeys, setCustomCourtKeys] = useState<Record<string, boolean>>({});

  const [isAddingPastTeam, setIsAddingPastTeam] = useState(false);
  const [newPastTeamName, setNewPastTeamName] = useState('');
  const [newPastSeasonLabel, setNewPastSeasonLabel] = useState('');

  useEffect(() => {
    setScreen({ type: 'overview' });
    setOpenSwipeMatchId(null);
    setIsAddingPastMatch(false);
    setIsAddingPastTeam(false);
    setConfirmRemoveMatchId(null);
    setInlinePlayerEdit(null);
    setIsSelectingMatches(false);
    setSelectedMatchIds([]);
    setConfirmBulkRemove(false);
  }, [activeTeam.id]);

  useEffect(() => {
    if (screen.type !== 'overview') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [screen.type]);

  const playerMap = useMemo(() => {
    const map = new Map<string, Team['players'][number]>();
    activeTeam.players.forEach((p) => map.set(p.id, p));
    return map;
  }, [activeTeam.players]);

  const isPractice = isTeamInPracticeMode(activeTeam);
  const loggableTeams = teams.filter((t) => !isTeamInPracticeMode(t));
  const deletedMatches = activeTeam.deletedHistory || [];
  const archivedSeasons = useMemo(
    () => getMergedArchivedSeasons(workspaceArchivedSeasons, teams),
    [workspaceArchivedSeasons, teams]
  );
  const currentWeekMatchId = loggedMatchByTeamId?.[activeTeam.id]?.id || null;
  const seasonRecord = useMemo(() => computeSeasonRecord(activeTeam), [activeTeam]);
  const hasScoredRecord = seasonRecord.wins + seasonRecord.losses + seasonRecord.ties > 0;
  const recordLabel = hasScoredRecord
    ? `${seasonRecord.wins}-${seasonRecord.losses}${seasonRecord.ties > 0 ? `-${seasonRecord.ties}` : ''}`
    : null;

  const selectedAlreadyLogged = loggableTeams
    .filter((t) => selectedLogTeamIds.has(t.id) && Boolean(loggedMatchByTeamId?.[t.id]))
    .map((t) => ({ team: t, entry: loggedMatchByTeamId![t.id] }));

  const activeMatch =
    screen.type === 'detail' || screen.type === 'edit-details' || screen.type === 'edit-lineup'
      ? activeTeam.history.find((m) => m.id === screen.matchId) || null
      : null;

  // Guard against deleted active match or removed player/season while inside a sub-screen
  useEffect(() => {
    if (
      (screen.type === 'detail' || screen.type === 'edit-details' || screen.type === 'edit-lineup') &&
      !activeMatch
    ) {
      setScreen({ type: 'overview' });
    } else if (screen.type === 'player' && !playerMap.has(screen.playerId)) {
      setScreen({ type: 'overview' });
    } else if (
      screen.type === 'archived-season' &&
      !archivedSeasons.some((s) => s.id === screen.seasonId)
    ) {
      setScreen({ type: 'overview' });
    }
  }, [screen, activeMatch, playerMap, archivedSeasons]);

  // =========================================================================
  // HANDLERS: EDIT DETAILS, EDIT LINEUP, INLINE PLAYER EDIT, REORDER, BULK
  // =========================================================================

  const openEditDetails = (match: MatchHistoryEntry) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    setDraftDate(match.date || '');
    setDraftOpponent(match.opponent || '');
    setDraftHomeAway(match.homeAway || 'Home');
    setDraftResult(match.result || '');
    setDraftScore(match.scoreSummary || '');
    setConfirmRemoveMatchId(null);
    setScreen({ type: 'edit-details', matchId: match.id });
  };

  const openEditLineup = (match: MatchHistoryEntry) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const nextSlots: HistoryDraftSlot[] = (match.entries || []).map((entry, idx) => ({
      key: `${entry.playerId}-${idx}-${uid('s')}`,
      playerId: entry.playerId,
      format: normalizeFormat(entry.format),
      court: entry.court || '',
      ourScore: entry.ourScore || '',
      oppScore: entry.oppScore || ''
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

    setDraftSlots(nextSlots);
    setDraftAvailableIds(Array.from(availSet));
    setCustomCourtKeys(nextCustom);
    setConfirmRemoveMatchId(null);
    setScreen({ type: 'edit-lineup', matchId: match.id });
  };

  const handleSaveDetails = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (!activeMatch || screen.type !== 'edit-details') return;

    updateLoggedMatch({
      ...activeMatch,
      date: draftDate.trim() || 'Match Day',
      opponent: draftOpponent.trim() || 'Opponent',
      homeAway: draftHomeAway,
      result: draftResult,
      scoreSummary: draftScore.trim()
    });
    setScreen({ type: 'detail', matchId: activeMatch.id });
  };

  const handleSaveLineup = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (!activeMatch || screen.type !== 'edit-lineup') return;

    const cleanedEntries: MatchHistoryPlayerEntry[] = draftSlots.map((s) => {
      const trimmedCourt = s.court.trim();
      const ourScore = cleanScoreDigits(s.ourScore);
      const oppScore = cleanScoreDigits(s.oppScore);
      return {
        playerId: s.playerId,
        format: s.format,
        ...(trimmedCourt ? { court: trimmedCourt } : {}),
        ...(ourScore ? { ourScore } : {}),
        ...(oppScore ? { oppScore } : {})
      };
    });
    const playedSet = new Set(cleanedEntries.map((e) => e.playerId));
    const mergedAvail = Array.from(new Set([...draftAvailableIds, ...playedSet]));

    updateLoggedMatch({
      ...activeMatch,
      entries: cleanedEntries,
      availablePlayerIds: mergedAvail
    });
    setScreen({ type: 'detail', matchId: activeMatch.id });
  };

  const handleSaveInlinePlayerEdit = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (!inlinePlayerEdit) return;
    const targetMatch = activeTeam.history.find((m) => m.id === inlinePlayerEdit.matchId);
    if (!targetMatch) {
      setInlinePlayerEdit(null);
      return;
    }
    const nextEntries = (targetMatch.entries || []).map((entry, idx) => {
      if (idx !== inlinePlayerEdit.entryIndex) return entry;
      const court = inlinePlayerEdit.court.trim();
      const ourScore = cleanScoreDigits(inlinePlayerEdit.ourScore);
      const oppScore = cleanScoreDigits(inlinePlayerEdit.oppScore);
      return {
        playerId: entry.playerId,
        format: inlinePlayerEdit.format,
        ...(court ? { court } : {}),
        ...(ourScore ? { ourScore } : {}),
        ...(oppScore ? { oppScore } : {})
      };
    });
    updateLoggedMatch({
      ...targetMatch,
      entries: nextEntries
    });
    setInlinePlayerEdit(null);
  };

  const moveMatch = (matchId: string, direction: -1 | 1) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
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

  const exitBulkSelect = () => {
    setIsSelectingMatches(false);
    setSelectedMatchIds([]);
    setConfirmBulkRemove(false);
  };

  const toggleSelectMatch = (matchId: string) => {
    setConfirmBulkRemove(false);
    setSelectedMatchIds((prev) =>
      prev.includes(matchId) ? prev.filter((id) => id !== matchId) : [...prev, matchId]
    );
  };

  const toggleSelectAllMatches = () => {
    setConfirmBulkRemove(false);
    const allIds = activeTeam.history.map((m) => m.id);
    const allSelected = allIds.length > 0 && allIds.every((id) => selectedMatchIds.includes(id));
    setSelectedMatchIds(allSelected ? [] : allIds);
  };

  const handleBulkRemoveSelected = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const idSet = new Set(selectedMatchIds);
    const removedMatches = activeTeam.history.filter((m) => idSet.has(m.id));
    if (removedMatches.length === 0) {
      exitBulkSelect();
      return;
    }

    const deletedAt = new Date().toISOString();
    updateActiveTeam((t) => {
      const nextHistory = t.history.filter((m) => !idSet.has(m.id));
      const archived = removedMatches.map((m) => ({ ...m, deletedAt }));
      const nextDeleted = pruneDeletedHistory([
        ...archived,
        ...(t.deletedHistory || []).filter((d) => !idSet.has(d.id))
      ]);
      return {
        ...t,
        history: nextHistory,
        deletedHistory: nextDeleted
      };
    });

    const count = removedMatches.length;
    exitBulkSelect();
    showToast(`Moved ${count} ${count === 1 ? 'match' : 'matches'} to Recently Deleted`);
  };

  const togglePrimaryPlayerFormat = (playerId: string, fmt: 'Doubles' | 'Singles' | 'Mixed') => {
    setDraftSlots((prev) => {
      const existingForPlayer = prev.filter((s) => s.playerId === playerId);
      if (existingForPlayer.length === 1 && existingForPlayer[0].format === fmt) {
        return prev.filter((s) => s.playerId !== playerId);
      }
      if (existingForPlayer.length >= 1) {
        const firstKey = existingForPlayer[0].key;
        return prev.map((s) => {
          if (s.key !== firstKey) return s;
          const keepCourt =
            !s.court || COURT_PRESETS[fmt].includes(s.court) || Boolean(customCourtKeys[s.key]);
          return { ...s, format: fmt, court: keepCourt ? s.court : '' };
        });
      }
      const newKey = `${playerId}-${uid('s')}`;
      return [
        ...prev,
        { key: newKey, playerId, format: fmt, court: '', ourScore: '', oppScore: '' }
      ];
    });
    setDraftAvailableIds((prev) => (prev.includes(playerId) ? prev : [...prev, playerId]));
  };

  const addExtraSlotForPlayer = (playerId: string) => {
    const existing = draftSlots.filter((s) => s.playerId === playerId);
    const defaultFmt: 'Doubles' | 'Singles' | 'Mixed' =
      existing.length > 0 && existing[0].format === 'Doubles' ? 'Singles' : 'Doubles';
    const newKey = `${playerId}-${uid('s')}`;
    setDraftSlots((prev) => [
      ...prev,
      { key: newKey, playerId, format: defaultFmt, court: '', ourScore: '', oppScore: '' }
    ]);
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
        const keepCourt =
          !s.court || COURT_PRESETS[fmt].includes(s.court) || Boolean(customCourtKeys[slotKey]);
        return { ...s, format: fmt, court: keepCourt ? s.court : '' };
      })
    );
  };

  const updateSlotCourt = (slotKey: string, court: string) => {
    setDraftSlots((prev) => prev.map((s) => (s.key === slotKey ? { ...s, court } : s)));
  };

  const updateSlotScore = (slotKey: string, side: 'ourScore' | 'oppScore', val: string) => {
    const clean = cleanScoreDigits(val);
    setDraftSlots((prev) => prev.map((s) => (s.key === slotKey ? { ...s, [side]: clean } : s)));
  };

  const toggleAvailableNotPlayed = (playerId: string) => {
    setDraftAvailableIds((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId]
    );
  };

  // Wrapper for focused drill-down screens using natural page scroll (no nested mobile scroll traps)
  const renderDrilldownShell = (content: ReactNode) => (
    <div
      className={`min-w-0 ${
        isDarkMode ? 'lg:bg-[#0B1424]' : 'lg:bg-[#F4F6FA]'
      }`}
    >
      <div className="w-full max-w-3xl mx-auto lg:py-6 lg:px-6">
        <div className={`rounded-2xl border shadow-sm ${cardSurface}`}>
          {content}
        </div>
      </div>
    </div>
  );

  // =========================================================================
  // SUB-SCREEN: EDIT MATCH DETAILS
  // =========================================================================
  if (screen.type === 'edit-details' && activeMatch) {
    const matchIdx = activeTeam.history.findIndex((m) => m.id === activeMatch.id);
    const totalMatches = activeTeam.history.length;

    return renderDrilldownShell(
      <MatchHistoryEditDetailsView
        activeMatch={activeMatch}
        matchIdx={matchIdx}
        totalMatches={totalMatches}
        draftDate={draftDate}
        setDraftDate={setDraftDate}
        draftOpponent={draftOpponent}
        setDraftOpponent={setDraftOpponent}
        draftHomeAway={draftHomeAway}
        setDraftHomeAway={setDraftHomeAway}
        draftScore={draftScore}
        setDraftScore={setDraftScore}
        draftResult={draftResult}
        setDraftResult={setDraftResult}
        moveMatch={moveMatch}
        onCancel={() => setScreen({ type: 'detail', matchId: activeMatch.id })}
        onSave={handleSaveDetails}
        isDarkMode={isDarkMode}
        theme={theme}
        ui={ui}
        groupCardBg={groupCardBg}
        rowMetaTone={rowMetaTone}
      />
    );
  }

  // =========================================================================
  // SUB-SCREEN: EDIT LINEUP & COURTS
  // =========================================================================
  if (screen.type === 'edit-lineup' && activeMatch) {
    return renderDrilldownShell(
      <MatchHistoryEditLineupView
        activeTeam={activeTeam}
        playerMap={playerMap}
        draftSlots={draftSlots}
        draftAvailableIds={draftAvailableIds}
        customCourtKeys={customCourtKeys}
        setCustomCourtKeys={setCustomCourtKeys}
        onClearSlots={() => {
          setDraftSlots([]);
          setCustomCourtKeys({});
        }}
        togglePrimaryPlayerFormat={togglePrimaryPlayerFormat}
        addExtraSlotForPlayer={addExtraSlotForPlayer}
        removeSlotByKey={removeSlotByKey}
        updateSlotFormat={updateSlotFormat}
        updateSlotCourt={updateSlotCourt}
        updateSlotScore={updateSlotScore}
        toggleAvailableNotPlayed={toggleAvailableNotPlayed}
        onCancel={() => setScreen({ type: 'detail', matchId: activeMatch.id })}
        onSave={handleSaveLineup}
        isDarkMode={isDarkMode}
        theme={theme}
        ui={ui}
        groupCardBg={groupCardBg}
        rowMetaTone={rowMetaTone}
      />
    );
  }

  // =========================================================================
  // SUB-SCREEN: MATCH DETAIL BREAKDOWN
  // =========================================================================
  if (screen.type === 'detail' && activeMatch) {
    const entries = activeMatch.entries || [];
    const playedIds = new Set(entries.map((e) => e.playerId));
    const availNotPlayed = (activeMatch.availablePlayerIds || [])
      .filter((id) => !playedIds.has(id))
      .map((id) => playerMap.get(id)?.name)
      .filter((n): n is string => Boolean(n));

    const entriesByPlayer: Array<{
      playerId: string;
      name: string;
      slots: MatchHistoryPlayerEntry[];
    }> = [];
    const seen = new Map<string, number>();
    entries.forEach((entry) => {
      const idx = seen.get(entry.playerId);
      if (idx !== undefined) {
        entriesByPlayer[idx].slots.push(entry);
      } else {
        seen.set(entry.playerId, entriesByPlayer.length);
        entriesByPlayer.push({
          playerId: entry.playerId,
          name: playerMap.get(entry.playerId)?.name || 'Former Player',
          slots: [entry]
        });
      }
    });

    return renderDrilldownShell(
      <MatchHistoryDetailView
        activeMatch={activeMatch}
        currentUserUid={currentUserUid}
        isCurrentWeekMatch={currentWeekMatchId === activeMatch.id}
        entries={entries}
        playedCount={playedIds.size}
        entriesByPlayer={entriesByPlayer}
        availNotPlayed={availNotPlayed}
        isConfirmingRemove={confirmRemoveMatchId === activeMatch.id}
        onBack={() => {
          setConfirmRemoveMatchId(null);
          setScreen({ type: 'overview' });
        }}
        onEditDetails={openEditDetails}
        onEditLineup={openEditLineup}
        onRequestRemove={(matchId) => setConfirmRemoveMatchId(matchId)}
        onCancelRemove={() => setConfirmRemoveMatchId(null)}
        onConfirmRemove={(targetId) => {
          deleteLoggedMatch(targetId);
          setConfirmRemoveMatchId(null);
          setScreen({ type: 'overview' });
        }}
        isWorkspaceOwner={isWorkspaceOwner}
        isDarkMode={isDarkMode}
        ui={ui}
        groupCardBg={groupCardBg}
        rowInteractive={rowInteractive}
        rowMetaTone={rowMetaTone}
      />
    );
  }

  // =========================================================================
  // SUB-SCREEN: PLAYER MATCH LOG
  // =========================================================================
  if (screen.type === 'player') {
    const player = playerMap.get(screen.playerId) || null;
    if (player) {
      const s = playerStats[player.id] || {
        totalPlayed: 0,
        doubles: 0,
        singles: 0,
        mixed: 0,
        timesOut: 0,
        gamesWon: 0
      };

      return renderDrilldownShell(
        <MatchHistoryPlayerDetailView
          player={player}
          stats={s}
          history={activeTeam.history}
          inlinePlayerEdit={inlinePlayerEdit}
          setInlinePlayerEdit={setInlinePlayerEdit}
          onSaveInlinePlayerEdit={handleSaveInlinePlayerEdit}
          onBack={() => {
            setInlinePlayerEdit(null);
            setScreen({ type: 'overview' });
          }}
          isWorkspaceOwner={isWorkspaceOwner}
          canEditHistory={isWorkspaceOwner}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
          groupCardBg={groupCardBg}
          rowInteractive={rowInteractive}
          rowMetaTone={rowMetaTone}
        />
      );
    }
  }

  // =========================================================================
  // SUB-SCREEN: TENNISLINK IMPORT
  // =========================================================================
  if (screen.type === 'import') {
    return renderDrilldownShell(
      <Suspense
        fallback={
          <div className={`flex-1 flex items-center justify-center p-8 text-xs font-semibold ${rowMetaTone}`}>
            Loading TennisLink importer…
          </div>
        }
      >
        <TennisLinkImportScreen
          activeTeam={activeTeam}
          updateActiveTeam={updateActiveTeam}
          scrollMode="page"
          onBack={() => setScreen({ type: 'overview' })}
          showToast={showToast}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      </Suspense>
    );
  }

  // =========================================================================
  // SUB-SCREEN: ARCHIVED SEASON DETAIL
  // =========================================================================
  if (screen.type === 'archived-season') {
    const season = archivedSeasons.find((s) => s.id === screen.seasonId);
    if (season) {
      return renderDrilldownShell(
        <MatchHistoryArchivedSeasonView
          key={`${season.id}-${screen.initialScreen || 'detail'}`}
          teamName={season.teamName || activeTeam.name}
          season={season}
          isWorkspaceOwner={isWorkspaceOwner}
          onBack={() => setScreen({ type: 'overview' })}
          onCopyRecap={(text, label) => copyPlainText(text, label)}
          onUpdateArchivedSeason={onUpdateArchivedSeason}
          onDeleteArchivedSeason={onDeleteArchivedSeason}
          showToast={showToast}
          initialScreen={screen.initialScreen || 'detail'}
          scrollMode="page"
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
          groupCardBg={groupCardBg}
          rowMetaTone={rowMetaTone}
        />
      );
    }
  }

  // =========================================================================
  // SUB-SCREEN: RECENTLY DELETED
  // =========================================================================
  if (screen.type === 'trash') {
    return renderDrilldownShell(
      <MatchHistoryTrashView
        deletedMatches={deletedMatches}
        onBack={() => setScreen({ type: 'overview' })}
        onRestoreDeletedMatch={restoreDeletedMatch}
        onPermanentlyDeleteMatch={permanentlyDeleteMatch}
        onEmptyDeletedMatches={emptyDeletedMatches}
        isDarkMode={isDarkMode}
        ui={ui}
        groupCardBg={groupCardBg}
        rowMetaTone={rowMetaTone}
      />
    );
  }

  // =========================================================================
  // OVERVIEW: 2-COLUMN MATCH LOG + SEASON ROSTER SUMMARY
  // =========================================================================
  const allMatchesSelected =
    activeTeam.history.length > 0 &&
    activeTeam.history.every((m) => selectedMatchIds.includes(m.id));
  const showArchiveAction =
    isWorkspaceOwner &&
    !isPractice &&
    Boolean(onOpenArchiveSeason) &&
    (activeTeam.history.length > 0 || !isTeamInOffseason(activeTeam));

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
          {/* LEFT COLUMN: MATCH LOG + PAST SEASONS + QUIET ACTIONS */}
          <section
            className={`phone-landscape:col-span-7 lg:col-span-7 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-8 flex flex-col gap-3.5 phone-landscape:gap-2.5 ${cardSurface} lg:bg-transparent`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <h2 className="text-base md:text-lg font-black tracking-tight">Match Log</h2>
                  {recordLabel && (
                    <span
                      className="text-sm font-black tabular-nums"
                      style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                    >
                      {recordLabel}
                    </span>
                  )}
                </div>
                <p className={`text-xs mt-0.5 tabular-nums ${subtleText}`}>
                  {activeTeam.history.length} match{activeTeam.history.length === 1 ? '' : 'es'} recorded
                  {activeTeam.history.length > 0 && !isSelectingMatches
                    ? isWorkspaceOwner
                      ? ' · Tap for details · Swipe to delete'
                      : ' · Tap for full details'
                    : ''}
                </p>
              </div>

              {!isLogTeamPickerOpen && !isPractice && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {isSelectingMatches ? (
                    <>
                      <button
                        type="button"
                        onClick={toggleSelectAllMatches}
                        {...btnProps('secondary', 'sm')}
                      >
                        {allMatchesSelected ? 'Clear' : 'Select All'}
                      </button>
                      <button
                        type="button"
                        onClick={exitBulkSelect}
                        {...btnProps('primary', 'sm')}
                      >
                        Done
                      </button>
                    </>
                  ) : (
                    <>
                      {isWorkspaceOwner && activeTeam.history.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpenSwipeMatchId(null);
                            setIsSelectingMatches(true);
                            setSelectedMatchIds([]);
                            setConfirmBulkRemove(false);
                          }}
                          {...btnProps('secondary', 'sm')}
                        >
                          Select
                        </button>
                      )}
                      {isWorkspaceOwner && (
                        <button
                          type="button"
                          onClick={() => setScreen({ type: 'import' })}
                          {...btnProps('secondary', 'sm')}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Import</span>
                        </button>
                      )}
                      {isWorkspaceOwner && (
                        <button
                          type="button"
                          onClick={() => setIsAddingPastMatch(true)}
                          {...btnProps('secondary', 'sm')}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Past</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLogTeamIds(new Set([activeTeam.id]));
                          setIsLogTeamPickerOpen(true);
                        }}
                        {...btnProps('primary', 'sm')}
                      >
                        ✓ Log Current
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {isPractice && (
              <div
                className={`rounded-2xl border px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-semibold ${
                  isDarkMode
                    ? 'bg-teal-500/12 border-teal-400/30 text-teal-200'
                    : 'bg-teal-50 border-teal-200 text-teal-900'
                }`}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  Practice Mode active — scrimmages &amp; practice scores stay off your official JTT record.
                </span>
              </div>
            )}

            {isLogTeamPickerOpen && (
              <div className={`rounded-2xl border p-3.5 space-y-2.5 ${mutedSurface}`}>
                <div className="text-sm font-extrabold">Select team(s) to log:</div>
                <div className="flex flex-wrap gap-1.5">
                  {loggableTeams.map((t) => {
                    const sel = selectedLogTeamIds.has(t.id);
                    const alreadyLogged = Boolean(loggedMatchByTeamId?.[t.id]);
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
                        <span>{t.name}</span>
                        {alreadyLogged && (
                          <span className="text-[10px] font-bold opacity-80">✓ Logged</span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {selectedAlreadyLogged.length > 0 && (
                  <p
                    className={`text-xs font-semibold leading-snug ${
                      isDarkMode ? 'text-amber-300' : 'text-amber-700'
                    }`}
                  >
                    {selectedAlreadyLogged.length === 1
                      ? `${selectedAlreadyLogged[0].team.name} was already ${formatLoggedAttribution(selectedAlreadyLogged[0].entry, currentUserUid).replace(/^L/, 'l')} — confirming will add another entry.`
                      : `${selectedAlreadyLogged.length} selected teams were already logged this week — confirming will add another entry.`}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsLogTeamPickerOpen(false)}
                    {...btnProps('secondary', 'sm')}
                  >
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

            {/* BULK REMOVE ACTION BAR */}
            {isSelectingMatches && (
              <div
                className={`rounded-xl border px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 ${mutedSurface}`}
              >
                {confirmBulkRemove ? (
                  <>
                    <span className="text-xs font-bold text-rose-500">
                      Move {selectedMatchIds.length}{' '}
                      {selectedMatchIds.length === 1 ? 'match' : 'matches'} to Recently Deleted?
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmBulkRemove(false)}
                        {...btnProps('secondary', 'sm')}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleBulkRemoveSelected}
                        {...btnProps('destructive', 'sm')}
                      >
                        Remove
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <span className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                      {selectedMatchIds.length === 0
                        ? 'Tap matches below to select'
                        : `${selectedMatchIds.length} selected`}
                    </span>
                    <button
                      type="button"
                      disabled={selectedMatchIds.length === 0}
                      onClick={() => setConfirmBulkRemove(true)}
                      {...btnProps('destructive', 'sm', 'disabled:opacity-45')}
                    >
                      <Trash className="w-3.5 h-3.5" />
                      <span>
                        Remove{selectedMatchIds.length > 0 ? ` (${selectedMatchIds.length})` : ''}
                      </span>
                    </button>
                  </>
                )}
              </div>
            )}

            {/* MATCH LIST */}
            <div className={`flex-1 divide-y ${dividerClass}`}>
              {activeTeam.history.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <p className={`text-sm font-semibold ${subtleText}`}>No matches logged yet.</p>
                  {isWorkspaceOwner && !isPractice && (
                    <p className={`text-xs ${subtleText}`}>
                      Log the current match, add a past match, or import from TennisLink.
                    </p>
                  )}
                </div>
              ) : isSelectingMatches ? (
                activeTeam.history.map((match) => {
                  const isSelected = selectedMatchIds.includes(match.id);
                  const playedCount = new Set((match.entries || []).map((e) => e.playerId)).size;
                  const res = formatResultText(match.result, match.scoreSummary, isDarkMode);
                  return (
                    <button
                      key={match.id}
                      type="button"
                      onClick={() => toggleSelectMatch(match.id)}
                      aria-pressed={isSelected}
                      className={`w-full min-h-[56px] py-3 px-1 flex items-center justify-between gap-3 text-left transition ${rowInteractive}`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                            isSelected
                              ? 'border-transparent'
                              : isDarkMode
                                ? 'border-slate-600 bg-slate-900'
                                : 'border-slate-300 bg-white'
                          }`}
                          style={
                            isSelected
                              ? isDarkMode
                                ? { backgroundColor: theme.accent400, color: theme.accentText }
                                : { backgroundColor: theme.dark900, color: theme.accent400 }
                              : undefined
                          }
                        >
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-extrabold truncate">
                            vs {match.opponent || 'Opponent'}
                          </div>
                          <div className={`text-xs mt-0.5 tabular-nums truncate ${subtleText}`}>
                            {match.date || 'Match Day'} · {match.homeAway || 'Home'} · {playedCount}{' '}
                            played
                          </div>
                        </div>
                      </div>
                      <span className={`text-xs font-extrabold tabular-nums shrink-0 ${res.className}`}>
                        {res.label}
                      </span>
                    </button>
                  );
                })
              ) : (
                activeTeam.history.map((match) => (
                  <SwipeableHistoryRow
                    key={match.id}
                    match={match}
                    currentUserUid={currentUserUid}
                    isCurrentWeekMatch={currentWeekMatchId === match.id}
                    isOpen={openSwipeMatchId === match.id}
                    onOpen={(id) => setOpenSwipeMatchId(id)}
                    onClose={() => setOpenSwipeMatchId(null)}
                    onEdit={(target) => {
                      setConfirmRemoveMatchId(null);
                      setScreen({ type: 'detail', matchId: target.id });
                    }}
                    onDelete={deleteLoggedMatch}
                    isWorkspaceOwner={isWorkspaceOwner}
                    isDarkMode={isDarkMode}
                  />
                ))
              )}
            </div>

            {/* PAST SEASONS (TAP FOR FULL ARCHIVED SEASON DETAIL) */}
            {!isSelectingMatches &&
              (archivedSeasons.length > 0 || (isWorkspaceOwner && onCreateArchivedSeason)) && (
                <div className={`pt-3 border-t ${borderLineClass} space-y-2 shrink-0`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Archive className={`w-4 h-4 shrink-0 ${subtleText}`} />
                      <span className="text-xs font-extrabold tracking-wide">
                        Past Seasons ({archivedSeasons.length})
                      </span>
                    </div>
                    {isWorkspaceOwner && onCreateArchivedSeason ? (
                      <button
                        type="button"
                        onClick={() => {
                          setNewPastTeamName('');
                          setNewPastSeasonLabel(
                            archivedSeasons[0]?.label || getDefaultSeasonLabel()
                          );
                          setIsAddingPastTeam((v) => !v);
                        }}
                        className={`text-xs font-extrabold inline-flex items-center gap-1 ${
                          isDarkMode ? 'text-[#C4E62D]' : 'text-[#0B192C]'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Past Team</span>
                      </button>
                    ) : (
                      <span className={`text-[11px] ${subtleText}`}>Tap for full archive</span>
                    )}
                  </div>

                  {isWorkspaceOwner && onCreateArchivedSeason && isAddingPastTeam && (
                    <div
                      className={`rounded-xl p-3 border space-y-2.5 ${mutedSurface} ${dividerClass}`}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          maxLength={60}
                          value={newPastTeamName}
                          onChange={(e) => setNewPastTeamName(e.target.value)}
                          placeholder="Team name (e.g., 12U Aces)"
                          autoFocus
                          className={`w-full h-9 px-3 rounded-lg border text-xs font-semibold ${inputSurface}`}
                        />
                        <input
                          type="text"
                          maxLength={60}
                          value={newPastSeasonLabel}
                          onChange={(e) => setNewPastSeasonLabel(e.target.value)}
                          placeholder="Season (e.g., Winter 2026)"
                          className={`w-full h-9 px-3 rounded-lg border text-xs font-semibold ${inputSurface}`}
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!newPastTeamName.trim()}
                          onClick={() => {
                            const created = onCreateArchivedSeason(
                              newPastTeamName.trim(),
                              newPastSeasonLabel.trim() || getDefaultSeasonLabel()
                            );
                            if (created) {
                              setIsAddingPastTeam(false);
                              setNewPastTeamName('');
                              setScreen({
                                type: 'archived-season',
                                seasonId: created.id,
                                initialScreen: 'import'
                              });
                            }
                          }}
                          {...btnProps('primary', 'sm', 'flex-1 disabled:opacity-50')}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Create &amp; Import Screenshots</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsAddingPastTeam(false)}
                          {...btnProps('secondary', 'sm', 'px-3 shrink-0')}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {archivedSeasons.length > 0 && (
                    <div className={`rounded-xl border overflow-hidden divide-y ${mutedSurface} ${dividerClass}`}>
                      {archivedSeasons.map((season) => {
                        const { wins, losses, ties, total } = season.record;
                        const recStr =
                          wins + losses + ties > 0
                            ? `${wins}-${losses}${ties > 0 ? `-${ties}` : ''}`
                            : `${total} logged`;
                        const archivedDate = formatArchivedSeasonDate(season.archivedAt);
                        return (
                          <div
                            key={season.id}
                            className="flex items-center justify-between gap-2 px-3 py-2.5"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setScreen({ type: 'archived-season', seasonId: season.id })
                              }
                              className="min-w-0 min-h-[44px] flex-1 flex items-center justify-between gap-2 text-left"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-extrabold truncate">
                                    {season.teamName
                                      ? `${season.teamName} — ${season.label}`
                                      : season.label}
                                  </span>
                                  <span className={`text-xs font-extrabold tabular-nums ${subtleText}`}>
                                    {recStr}
                                  </span>
                                </div>
                                <div className={`text-xs mt-0.5 tabular-nums ${subtleText}`}>
                                  {total} {total === 1 ? 'match' : 'matches'}
                                  {archivedDate ? ` · Archived ${archivedDate}` : ''}
                                </div>
                              </div>
                              <ChevronRight className={`w-4 h-4 shrink-0 ${subtleText}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                copyPlainText(
                                  buildSeasonWrapUpText(season.teamName || activeTeam.name, season),
                                  'Season recap'
                                )
                              }
                              {...btnProps('secondary', 'sm', 'min-h-[36px] px-2.5 shrink-0')}
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>Recap</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

            {/* FOOTER ACTIONS: ARCHIVE SEASON + RECENTLY DELETED (HEAD COACH) */}
            {!isSelectingMatches &&
              isWorkspaceOwner &&
              (showArchiveAction || deletedMatches.length > 0) && (
                <div
                  className={`mt-auto pt-2 border-t ${borderLineClass} divide-y ${dividerClass} shrink-0`}
                >
                  {showArchiveAction && onOpenArchiveSeason && (
                    <button
                      type="button"
                      onClick={onOpenArchiveSeason}
                      className={`w-full min-h-[46px] px-2 py-2.5 flex items-center justify-between gap-3 text-left rounded-xl transition ${rowInteractive}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Archive className={`w-4 h-4 shrink-0 ${subtleText}`} />
                        <span className="text-xs font-extrabold truncate">End &amp; Archive Season</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`text-[11px] font-medium ${subtleText}`}>Save &amp; start fresh</span>
                        <ChevronRight className={`w-4 h-4 ${subtleText}`} />
                      </div>
                    </button>
                  )}

                  {deletedMatches.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setScreen({ type: 'trash' })}
                      className={`w-full min-h-[46px] px-2 py-2.5 flex items-center justify-between gap-3 text-left rounded-xl transition ${rowInteractive}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Trash className={`w-4 h-4 shrink-0 ${subtleText}`} />
                        <span className="text-xs font-extrabold truncate">Recently Deleted</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`text-xs font-bold tabular-nums ${subtleText}`}>
                          {deletedMatches.length}
                        </span>
                        <ChevronRight className={`w-4 h-4 ${subtleText}`} />
                      </div>
                    </button>
                  )}
                </div>
              )}
          </section>

          {/* RIGHT COLUMN: SEASON ROSTER SUMMARY (TAPPABLE FOR PLAYER MATCH LOG) */}
          <section
            className={`phone-landscape:col-span-5 lg:col-span-5 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-8 flex flex-col gap-3 phone-landscape:gap-2.5 ${cardSurface} ${
              isDarkMode ? 'lg:bg-[#0F1B2E]/65' : 'lg:bg-[#F4F6FA]'
            }`}
          >
            <div className="shrink-0">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base md:text-lg font-black tracking-tight">Season Roster Summary</h2>
                <span className={`hidden md:inline text-[11px] font-bold ${subtleText}`}>
                  Dbl · Sgl · Out
                </span>
              </div>
              <p className={`text-xs mt-0.5 ${subtleText}`}>
                Tap a player for match log &amp; court scores
              </p>
            </div>

            <div className={`flex-1 divide-y ${dividerClass}`}>
              {activeTeam.players.length === 0 ? (
                <p className={`py-4 text-center text-sm ${subtleText}`}>
                  No players on this team roster yet.
                </p>
              ) : (
                activeTeam.players.map((p) => {
                  const st = playerStats[p.id] || {
                    totalPlayed: 0,
                    doubles: 0,
                    singles: 0,
                    mixed: 0,
                    timesOut: 0,
                    gamesWon: 0
                  };
                  const totalEvents = st.doubles + st.singles + st.mixed + st.timesOut;
                  const breakdownParts = [`${st.doubles}D`, `${st.singles}S`];
                  if (st.mixed > 0) breakdownParts.push(`${st.mixed}Mx`);
                  breakdownParts.push(`${st.timesOut} out`);

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setInlinePlayerEdit(null);
                        setScreen({ type: 'player', playerId: p.id });
                      }}
                      className={`w-full min-h-[56px] py-3 px-1.5 -mx-1.5 rounded-xl text-left space-y-1.5 transition ${rowInteractive}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-extrabold truncate">{p.name}</div>
                          <div className={`text-xs mt-0.5 tabular-nums ${subtleText}`}>
                            {breakdownParts.join(' · ')}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-extrabold tabular-nums">
                              {st.gamesWon} games won
                            </div>
                            <div className={`text-[11px] font-medium tabular-nums ${subtleText}`}>
                              {st.totalPlayed} played
                            </div>
                          </div>
                          <ChevronRight className={`w-4 h-4 shrink-0 ${subtleText}`} />
                        </div>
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
                          {st.mixed > 0 && (
                            <div
                              title={`${st.mixed} Mixed`}
                              className="bg-teal-500"
                              style={{ width: `${(st.mixed / totalEvents) * 100}%` }}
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
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>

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
