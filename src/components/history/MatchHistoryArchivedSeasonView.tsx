import { Suspense, useEffect, useState } from 'react';
import type { AppTheme, ArchivedSeason, HomeAway, MatchHistoryEntry, UiStyles } from '../../types';
import {
  archivedSeasonToVirtualTeam,
  buildSeasonWrapUpText,
  formatArchivedSeasonDate,
  recomputeArchivedSeason
} from '../../utils/teamHelpers';
import { applyTennisLinkImportToArchivedSeason } from '../../utils/tennisLinkParser';
import { uid } from '../../utils/storage';
import { Archive, ChevronLeft, ChevronRight, Copy, Plus, Trash, Upload } from '../Icons';
import { formatResultText, inferResultFromScore } from './matchHistoryHelpers';

import { lazyWithRetry } from '../../utils/lazyWithRetry';

const TennisLinkImportScreen = lazyWithRetry(() =>
  import('../TennisLinkImportScreen').then((m) => ({ default: m.TennisLinkImportScreen }))
);

export interface MatchHistoryArchivedSeasonViewProps {
  teamName: string;
  season: ArchivedSeason;
  isWorkspaceOwner: boolean;
  onBack: () => void;
  onCopyRecap: (text: string, label?: string) => void;
  onUpdateArchivedSeason?: (updated: ArchivedSeason) => void;
  onDeleteArchivedSeason?: (seasonId: string) => void;
  showToast?: (msg: string) => void;
  initialScreen?: 'detail' | 'import';
  initialEditUnlocked?: boolean;
  scrollMode?: 'container' | 'page';
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
  groupCardBg: string;
  rowMetaTone: string;
}

interface MatchDraft {
  id: string | null;
  date: string;
  opponent: string;
  homeAway: HomeAway;
  result: '' | 'W' | 'L' | 'T';
  scoreSummary: string;
}

export function MatchHistoryArchivedSeasonView({
  teamName,
  season,
  isWorkspaceOwner,
  onBack,
  onCopyRecap,
  onUpdateArchivedSeason,
  onDeleteArchivedSeason,
  showToast,
  initialScreen = 'detail',
  initialEditUnlocked = false,
  scrollMode = 'container',
  isDarkMode,
  theme,
  ui,
  groupCardBg,
  rowMetaTone
}: MatchHistoryArchivedSeasonViewProps) {
  const { dividerClass, inputSurface, mutedSurface, segmentedTrack, segmentedTabProps, btnProps } = ui;
  const isOwnerEditable = Boolean(isWorkspaceOwner && onUpdateArchivedSeason);
  const isPageScroll = scrollMode === 'page';

  const [isEditUnlocked, setIsEditUnlocked] = useState(
    Boolean(isOwnerEditable && (initialEditUnlocked || initialScreen === 'import'))
  );
  const [isConfirmingEdit, setIsConfirmingEdit] = useState(false);
  const canEdit = Boolean(isOwnerEditable && isEditUnlocked);

  const [subScreen, setSubScreen] = useState<'detail' | 'import'>(
    initialScreen === 'import' && isOwnerEditable ? 'import' : 'detail'
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Season metadata edit state (Team Name + Season Label)
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [draftTeamName, setDraftTeamName] = useState(season.teamName || teamName || '');
  const [draftSeasonLabel, setDraftSeasonLabel] = useState(season.label || '');

  // Match inline edit/add state
  const [matchDraft, setMatchDraft] = useState<MatchDraft | null>(null);

  // Player inline rename state (fixes OCR typos cleanly)
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [draftPlayerName, setDraftPlayerName] = useState('');

  useEffect(() => {
    setDraftTeamName(season.teamName || teamName || '');
    setDraftSeasonLabel(season.label || '');
  }, [season.id, season.teamName, season.label, teamName]);

  useEffect(() => {
    if (isPageScroll) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [subScreen, isPageScroll]);

  const displayTeamName = season.teamName || teamName || 'JTT Team';
  const { wins, losses, ties, total } = season.record;
  const hasScoredRecord = wins + losses + ties > 0;
  const recordStr = hasScoredRecord
    ? `${wins}-${losses}${ties > 0 ? `-${ties}` : ''}`
    : total > 0
      ? `${total} logged`
      : '0 matches';
  const archivedDate = formatArchivedSeasonDate(season.archivedAt);

  // Sum total games won and lost across all scored matches in this archived season
  let seasonGamesWon = 0;
  let seasonGamesLost = 0;
  let hasSeasonGames = false;
  (season.matches || []).forEach((m) => {
    const parsed = String(m.scoreSummary || '')
      .trim()
      .match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (parsed) {
      seasonGamesWon += parseInt(parsed[1], 10);
      seasonGamesLost += parseInt(parsed[2], 10);
      hasSeasonGames = true;
    }
  });

  const playerNameById = new Map<string, string>();
  (season.playerSummaries || []).forEach((p) => {
    if (p.playerId) playerNameById.set(p.playerId, p.name);
  });

  const editingMatchRecord = matchDraft?.id
    ? season.matches.find((m) => m.id === matchDraft.id) || null
    : null;

  const handleSaveMeta = () => {
    if (!onUpdateArchivedSeason) return;
    const cleanTeam = draftTeamName.trim().slice(0, 60);
    const cleanLabel = draftSeasonLabel.trim().slice(0, 60);
    if (!cleanTeam || !cleanLabel) {
      showToast?.('Enter both team name and season');
      return;
    }
    const next = recomputeArchivedSeason({
      ...season,
      teamName: cleanTeam,
      label: cleanLabel
    });
    onUpdateArchivedSeason(next);
    setIsEditingMeta(false);
    showToast?.('Archived season updated');
  };

  const openEditMatch = (match: MatchHistoryEntry) => {
    if (!canEdit) return;
    setMatchDraft({
      id: match.id,
      date: match.date || '',
      opponent: match.opponent || '',
      homeAway: match.homeAway || 'Home',
      result: match.result || '',
      scoreSummary: match.scoreSummary || ''
    });
  };

  const openAddMatch = () => {
    if (!canEdit) return;
    setMatchDraft({
      id: null,
      date: '',
      opponent: '',
      homeAway: 'Home',
      result: '',
      scoreSummary: ''
    });
  };

  const handleSaveMatchDraft = () => {
    if (!onUpdateArchivedSeason || !matchDraft) return;
    const cleanOpp = matchDraft.opponent.trim() || 'Opponent';
    const cleanDate = matchDraft.date.trim() || 'Match Day';
    const cleanScore = matchDraft.scoreSummary.trim();

    let nextMatches: MatchHistoryEntry[];
    if (matchDraft.id) {
      nextMatches = season.matches.map((m) =>
        m.id === matchDraft.id
          ? {
              ...m,
              date: cleanDate,
              opponent: cleanOpp,
              homeAway: matchDraft.homeAway,
              result: matchDraft.result,
              scoreSummary: cleanScore
            }
          : m
      );
    } else {
      const created: MatchHistoryEntry = {
        id: uid('mh'),
        date: cleanDate,
        opponent: cleanOpp,
        homeAway: matchDraft.homeAway,
        result: matchDraft.result,
        scoreSummary: cleanScore,
        entries: []
      };
      nextMatches = [created, ...season.matches];
    }

    onUpdateArchivedSeason(
      recomputeArchivedSeason({
        ...season,
        matches: nextMatches
      })
    );
    setMatchDraft(null);
    showToast?.(matchDraft.id ? 'Match updated' : 'Match added');
  };

  const handleDeleteMatch = (matchId: string) => {
    if (!onUpdateArchivedSeason) return;
    const nextMatches = season.matches.filter((m) => m.id !== matchId);
    onUpdateArchivedSeason(
      recomputeArchivedSeason({
        ...season,
        matches: nextMatches
      })
    );
    setMatchDraft(null);
    showToast?.('Match removed from archive');
  };

  const handleSavePlayerRename = (playerId: string) => {
    if (!onUpdateArchivedSeason) return;
    const cleanName = draftPlayerName.trim();
    if (!cleanName) return;

    // If renamed to match another player on this archived season, merge them cleanly
    const targetPlayer = season.playerSummaries.find(
      (p) =>
        p.playerId !== playerId &&
        p.name.trim().toLowerCase() === cleanName.toLowerCase()
    );

    if (targetPlayer) {
      const mergedMatches = season.matches.map((m) => ({
        ...m,
        entries: (m.entries || []).map((e) =>
          e.playerId === playerId ? { ...e, playerId: targetPlayer.playerId } : e
        ),
        ...(m.availablePlayerIds
          ? {
              availablePlayerIds: Array.from(
                new Set(
                  m.availablePlayerIds.map((pid) =>
                    pid === playerId ? targetPlayer.playerId : pid
                  )
                )
              )
            }
          : {})
      }));
      const remainingSummaries = season.playerSummaries.filter(
        (p) => p.playerId !== playerId
      );
      onUpdateArchivedSeason(
        recomputeArchivedSeason({
          ...season,
          matches: mergedMatches,
          playerSummaries: remainingSummaries
        })
      );
      setEditingPlayerId(null);
      showToast?.(`Merged into ${targetPlayer.name}`);
      return;
    }

    const nextSummaries = season.playerSummaries.map((p) =>
      p.playerId === playerId ? { ...p, name: cleanName } : p
    );
    onUpdateArchivedSeason(
      recomputeArchivedSeason({
        ...season,
        playerSummaries: nextSummaries
      })
    );
    setEditingPlayerId(null);
    showToast?.('Player name updated');
  };

  const handleRemovePlayer = (playerId: string) => {
    if (!onUpdateArchivedSeason) return;
    const nextMatches = season.matches.map((m) => ({
      ...m,
      entries: (m.entries || []).filter((e) => e.playerId !== playerId),
      ...(m.availablePlayerIds
        ? { availablePlayerIds: m.availablePlayerIds.filter((pid) => pid !== playerId) }
        : {})
    }));
    const nextSummaries = season.playerSummaries.filter((p) => p.playerId !== playerId);
    onUpdateArchivedSeason(
      recomputeArchivedSeason({
        ...season,
        matches: nextMatches,
        playerSummaries: nextSummaries
      })
    );
    setEditingPlayerId(null);
    showToast?.('Player removed from archive');
  };

  if (subScreen === 'import' && canEdit) {
    return (
      <Suspense
        fallback={
          <div className={`flex-1 flex items-center justify-center p-8 text-xs font-semibold ${rowMetaTone}`}>
            Loading TennisLink importer…
          </div>
        }
      >
        <TennisLinkImportScreen
          activeTeam={archivedSeasonToVirtualTeam(season)}
          archivedMode
          scrollMode={scrollMode}
          backLabel={season.label}
          onConfirmArchivedImport={(previews) => {
            if (!onUpdateArchivedSeason) return;
            const res = applyTennisLinkImportToArchivedSeason(season, previews);
            onUpdateArchivedSeason(res.season);
            const parts: string[] = [];
            if (res.updatedCount > 0) parts.push(`updated ${res.updatedCount}`);
            if (res.addedCount > 0) parts.push(`added ${res.addedCount}`);
            showToast?.(
              parts.length > 0 ? `Imported into archive: ${parts.join(', ')}` : 'Archived season updated'
            );
          }}
          onBack={() => setSubScreen('detail')}
          showToast={(msg) => showToast?.(msg)}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      </Suspense>
    );
  }

  return (
    <div className={isPageScroll ? 'flex flex-col' : 'flex-1 min-h-0 flex flex-col overflow-hidden'}>
      <div
        className={`px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 border-b ${
          isPageScroll
            ? 'sticky top-[calc(3.5rem+env(safe-area-inset-top))] lg:top-0 phone-landscape:top-0 z-20 rounded-t-2xl backdrop-blur-md'
            : ''
        } ${
          isDarkMode ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200/80 bg-white/95'
        }`}
      >
        <button
          type="button"
          onClick={onBack}
          className={`min-h-[36px] px-1.5 -ml-1.5 inline-flex items-center gap-1 text-xs font-bold transition ${rowMetaTone}`}
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Past Seasons</span>
        </button>
        <div className="min-w-0 text-center">
          <div className="text-sm font-extrabold truncate">{displayTeamName}</div>
          <div className={`text-[11px] font-medium truncate ${rowMetaTone}`}>{season.label}</div>
        </div>
        <button
          type="button"
          onClick={() => onCopyRecap(buildSeasonWrapUpText(displayTeamName, season), 'Season recap')}
          {...btnProps('secondary', 'sm', 'min-h-[34px] px-2.5 shrink-0')}
        >
          <Copy className="w-3.5 h-3.5" />
          <span>Recap</span>
        </button>
      </div>

      <div
        className={
          isPageScroll
            ? 'px-3.5 py-4 space-y-4'
            : 'flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-4 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] space-y-4'
        }
      >
        {/* Archived Team Summary Header Card */}
        <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Archive className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                <div className="text-base font-black tracking-tight truncate">{displayTeamName}</div>
              </div>
              <div className={`text-xs mt-0.5 tabular-nums ${rowMetaTone}`}>
                {season.label}
                {archivedDate ? ` · Archived ${archivedDate}` : ''}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xl font-black tracking-tight tabular-nums leading-none">
                {recordStr}
              </div>
              <div className={`text-[11px] font-semibold mt-1 tabular-nums ${rowMetaTone}`}>
                {total} {total === 1 ? 'match' : 'matches'}
                {hasSeasonGames ? ` · ${seasonGamesWon}-${seasonGamesLost} games` : ''}
              </div>
            </div>
          </div>

          {isOwnerEditable && !isEditUnlocked && !isConfirmingEdit && (
            <div className="flex justify-end pt-0.5">
              <button
                type="button"
                onClick={() => setIsConfirmingEdit(true)}
                {...btnProps('secondary', 'sm', 'min-h-[34px] px-3.5')}
              >
                Edit
              </button>
            </div>
          )}

          {isOwnerEditable && !isEditUnlocked && isConfirmingEdit && (
            <div
              className={`rounded-xl p-3 border space-y-2.5 ${
                isDarkMode
                  ? 'bg-amber-950/35 border-amber-700/60'
                  : 'bg-amber-50 border-amber-200'
              }`}
            >
              <div className="space-y-0.5">
                <div
                  className={`text-xs font-extrabold ${
                    isDarkMode ? 'text-amber-300' : 'text-amber-900'
                  }`}
                >
                  Edit archived file?
                </div>
                <p
                  className={`text-xs leading-relaxed ${
                    isDarkMode ? 'text-amber-200/90' : 'text-amber-800'
                  }`}
                >
                  You are about to edit an archived season ({season.label}). Changes will update
                  saved match scores and player stats.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsConfirmingEdit(false)}
                  {...btnProps('secondary', 'sm', 'flex-1 min-h-[36px]')}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsConfirmingEdit(false);
                    setIsEditUnlocked(true);
                  }}
                  {...btnProps('primary', 'sm', 'flex-1 min-h-[36px]')}
                >
                  Continue Editing
                </button>
              </div>
            </div>
          )}

          {canEdit && !isEditingMeta && (
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setSubScreen('import')}
                {...btnProps('primary', 'sm', 'flex-1 min-h-[38px]')}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import Screenshots</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftTeamName(displayTeamName);
                  setDraftSeasonLabel(season.label);
                  setIsEditingMeta(true);
                }}
                {...btnProps('secondary', 'sm', 'min-h-[38px] px-3.5 shrink-0')}
              >
                Edit Info
              </button>
            </div>
          )}

          {canEdit && isEditingMeta && (
            <div className={`rounded-xl p-3 border space-y-2.5 ${mutedSurface} ${dividerClass}`}>
              <div className="space-y-1">
                <label
                  htmlFor="archived-meta-team-name"
                  className={`text-xs font-bold uppercase tracking-wide ${rowMetaTone}`}
                >
                  Team Name
                </label>
                <input
                  id="archived-meta-team-name"
                  type="text"
                  maxLength={60}
                  value={draftTeamName}
                  onChange={(e) => setDraftTeamName(e.target.value)}
                  placeholder="e.g., 14U Aces"
                  className={`w-full h-11 px-3 rounded-xl border text-sm font-semibold ${inputSurface}`}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="archived-meta-season-label"
                  className={`text-xs font-bold uppercase tracking-wide ${rowMetaTone}`}
                >
                  Season Label
                </label>
                <input
                  id="archived-meta-season-label"
                  type="text"
                  maxLength={60}
                  value={draftSeasonLabel}
                  onChange={(e) => setDraftSeasonLabel(e.target.value)}
                  placeholder="e.g., Winter 2026"
                  className={`w-full h-11 px-3 rounded-xl border text-sm font-semibold ${inputSurface}`}
                />
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setIsEditingMeta(false)}
                  {...btnProps('secondary', 'sm', 'flex-1')}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveMeta}
                  {...btnProps('primary', 'sm', 'flex-1')}
                >
                  Save Info
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Inline Match Add/Edit Form */}
        {canEdit && matchDraft && (
          <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-extrabold">
                {matchDraft.id ? 'Edit Match' : 'Add Match'}
              </div>
              <button
                type="button"
                onClick={() => setMatchDraft(null)}
                className={`text-xs font-bold ${rowMetaTone}`}
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="archived-match-date"
                  className={`text-xs font-bold uppercase tracking-wide ${rowMetaTone}`}
                >
                  Date
                </label>
                <input
                  id="archived-match-date"
                  type="text"
                  value={matchDraft.date}
                  onChange={(e) => setMatchDraft((prev) => (prev ? { ...prev, date: e.target.value } : null))}
                  placeholder="e.g., Sun, Dec 13"
                  className={`w-full h-11 px-3 rounded-xl border text-sm font-semibold ${inputSurface}`}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="archived-match-opponent"
                  className={`text-xs font-bold uppercase tracking-wide ${rowMetaTone}`}
                >
                  Opponent
                </label>
                <input
                  id="archived-match-opponent"
                  type="text"
                  value={matchDraft.opponent}
                  onChange={(e) =>
                    setMatchDraft((prev) => (prev ? { ...prev, opponent: e.target.value } : null))
                  }
                  placeholder="Opponent team name"
                  className={`w-full h-11 px-3 rounded-xl border text-sm font-semibold ${inputSurface}`}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <div className={`text-xs font-bold uppercase tracking-wide ${rowMetaTone}`}>
                  Home / Away
                </div>
                <div className={`p-1 rounded-xl grid grid-cols-2 gap-1 ${segmentedTrack}`}>
                  {(['Home', 'Away'] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() =>
                        setMatchDraft((prev) => (prev ? { ...prev, homeAway: side } : null))
                      }
                      {...segmentedTabProps(matchDraft.homeAway === side, 'py-1.5 text-xs font-extrabold')}
                    >
                      {side}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="archived-match-score"
                  className={`text-xs font-bold uppercase tracking-wide ${rowMetaTone}`}
                >
                  Score (Ours-Theirs)
                </label>
                <input
                  id="archived-match-score"
                  type="text"
                  value={matchDraft.scoreSummary}
                  onChange={(e) => {
                    const nextScore = e.target.value;
                    const inferred = inferResultFromScore(nextScore);
                    setMatchDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            scoreSummary: nextScore,
                            ...(inferred ? { result: inferred } : {})
                          }
                        : null
                    );
                  }}
                  placeholder="e.g., 32-12"
                  className={`w-full h-11 px-3 rounded-xl border text-sm font-semibold tabular-nums ${inputSurface}`}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div
                id="archived-match-result-label"
                className={`text-xs font-bold uppercase tracking-wide ${rowMetaTone}`}
              >
                Result
              </div>
              <div
                role="group"
                aria-labelledby="archived-match-result-label"
                className={`p-1 rounded-xl grid grid-cols-4 gap-1 ${segmentedTrack}`}
              >
                {([
                  { value: 'W', label: 'Win' },
                  { value: 'L', label: 'Loss' },
                  { value: 'T', label: 'Tie' },
                  { value: '', label: 'None' }
                ] as const).map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() =>
                      setMatchDraft((prev) => (prev ? { ...prev, result: opt.value } : null))
                    }
                    {...segmentedTabProps(matchDraft.result === opt.value, 'py-1.5 text-xs font-extrabold')}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {editingMatchRecord && (editingMatchRecord.entries || []).length > 0 && (
              <div className={`rounded-xl border divide-y ${mutedSurface} ${dividerClass}`}>
                <div className={`px-3 py-2 text-[11px] font-bold uppercase tracking-wide ${rowMetaTone}`}>
                  Our Court Scores
                </div>
                {(() => {
                  const grouped: Array<{ court: string; players: string[]; score: string }> = [];
                  const idxByCourt = new Map<string, number>();
                  (editingMatchRecord.entries || []).forEach((entry) => {
                    const courtName = entry.court || entry.format;
                    const scoreStr =
                      entry.ourScore && entry.oppScore
                        ? `${entry.ourScore}-${entry.oppScore}`
                        : entry.ourScore
                          ? `${entry.ourScore} games`
                          : '—';
                    const key = `${courtName}|${scoreStr}`;
                    const pName = playerNameById.get(entry.playerId) || 'Player';
                    const existingIdx = idxByCourt.get(key);
                    if (existingIdx !== undefined) {
                      grouped[existingIdx].players.push(pName);
                    } else {
                      idxByCourt.set(key, grouped.length);
                      grouped.push({ court: courtName, players: [pName], score: scoreStr });
                    }
                  });
                  return grouped.map((row, idx) => (
                    <div
                      key={`${row.court}-${idx}`}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-bold">{row.court}</span>
                        <span className={`ml-1.5 ${rowMetaTone}`}>{row.players.join(' / ')}</span>
                      </div>
                      <span className="font-extrabold tabular-nums shrink-0">{row.score}</span>
                    </div>
                  ));
                })()}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              {matchDraft.id && (
                <button
                  type="button"
                  onClick={() => handleDeleteMatch(matchDraft.id!)}
                  {...btnProps('destructive', 'sm', 'px-3 shrink-0')}
                >
                  <Trash className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveMatchDraft}
                {...btnProps('primary', 'sm', 'flex-1')}
              >
                {matchDraft.id ? 'Save Match' : 'Add Match'}
              </button>
            </div>
          </div>
        )}

        {/* Matches Section */}
        <div className="space-y-1.5">
          <div className="px-1 flex items-center justify-between gap-2">
            <div className={`text-xs font-extrabold uppercase tracking-wide ${rowMetaTone}`}>
              Matches ({season.matches.length})
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={openAddMatch}
                className={`text-xs font-extrabold inline-flex items-center gap-1 ${
                  isDarkMode ? 'text-brand-lime' : 'text-brand-navy'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Match</span>
              </button>
            )}
          </div>
          {season.matches.length === 0 ? (
            <div className={`rounded-2xl p-5 text-center space-y-2 ${groupCardBg}`}>
              <div className={`text-xs ${rowMetaTone}`}>
                No matches in this archived season yet.
              </div>
              {canEdit && (
                <p className={`text-[11px] ${rowMetaTone}`}>
                  Tap <span className="font-bold">Import Screenshots</span> above to pull match
                  scores and player stats from TennisLink.
                </p>
              )}
            </div>
          ) : (
            <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${dividerClass}`}>
              {season.matches.map((match) => {
                const res = formatResultText(match.result, match.scoreSummary, isDarkMode);
                const playedCount = new Set((match.entries || []).map((e) => e.playerId)).size;
                if (canEdit) {
                  return (
                    <button
                      key={match.id}
                      type="button"
                      onClick={() => openEditMatch(match)}
                      className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition ${
                        isDarkMode ? 'hover:bg-slate-800/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold truncate">
                          vs {match.opponent || 'Opponent'}
                        </div>
                        <div className={`text-xs mt-0.5 tabular-nums ${rowMetaTone}`}>
                          {match.date || 'Match Day'} · {match.homeAway || 'Home'}
                          {playedCount > 0 ? ` · ${playedCount} played` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`text-xs font-extrabold tabular-nums ${res.className}`}>
                          {res.label}
                        </span>
                        <ChevronRight className={`w-3.5 h-3.5 ${rowMetaTone}`} />
                      </div>
                    </button>
                  );
                }
                return (
                  <div
                    key={match.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold truncate">
                        vs {match.opponent || 'Opponent'}
                      </div>
                      <div className={`text-xs mt-0.5 tabular-nums ${rowMetaTone}`}>
                        {match.date || 'Match Day'} · {match.homeAway || 'Home'}
                        {playedCount > 0 ? ` · ${playedCount} played` : ''}
                      </div>
                    </div>
                    <span className={`text-xs font-extrabold tabular-nums shrink-0 ${res.className}`}>
                      {res.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Player Stats Section */}
        <div className="space-y-1.5">
          <div className="px-1 flex items-center justify-between gap-2">
            <div className={`text-xs font-extrabold uppercase tracking-wide ${rowMetaTone}`}>
              Player Stats ({season.playerSummaries.length})
            </div>
            {canEdit && season.playerSummaries.length > 0 && (
              <span className={`text-[11px] ${rowMetaTone}`}>Tap player to rename</span>
            )}
          </div>
          {season.playerSummaries.length === 0 ? (
            <div className={`rounded-2xl p-5 text-center text-xs ${groupCardBg} ${rowMetaTone}`}>
              No player stats saved for this season yet.
            </div>
          ) : (
            <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${dividerClass}`}>
              {season.playerSummaries.map((p) => {
                const parts = [`${p.doubles}D`, `${p.singles}S`];
                if (p.mixed > 0) parts.push(`${p.mixed}Mx`);
                parts.push(`${p.timesOut} out`);
                const isEditingThisPlayer = canEdit && editingPlayerId === p.playerId;

                if (isEditingThisPlayer) {
                  return (
                    <div key={p.playerId} className="px-4 py-3 flex items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Edit player name for ${p.name}`}
                        value={draftPlayerName}
                        onChange={(e) => setDraftPlayerName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSavePlayerRename(p.playerId);
                          if (e.key === 'Escape') setEditingPlayerId(null);
                        }}
                        autoFocus
                        className={`flex-1 min-w-0 h-10 px-3 rounded-lg border text-sm font-semibold ${inputSurface}`}
                      />
                      <button
                        type="button"
                        onClick={() => handleSavePlayerRename(p.playerId)}
                        {...btnProps('primary', 'sm', 'px-3 shrink-0')}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${p.name}`}
                        onClick={() => handleRemovePlayer(p.playerId)}
                        {...btnProps('destructive', 'sm', 'px-2.5 shrink-0')}
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPlayerId(null)}
                        {...btnProps('secondary', 'sm', 'px-2.5 shrink-0')}
                      >
                        Cancel
                      </button>
                    </div>
                  );
                }

                if (canEdit) {
                  return (
                    <button
                      key={p.playerId}
                      type="button"
                      onClick={() => {
                        setEditingPlayerId(p.playerId);
                        setDraftPlayerName(p.name);
                      }}
                      className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition ${
                        isDarkMode ? 'hover:bg-slate-800/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold truncate">{p.name}</div>
                        <div className={`text-xs mt-0.5 tabular-nums ${rowMetaTone}`}>
                          {parts.join(' · ')}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-extrabold tabular-nums">
                          {p.gamesWon} games won
                        </div>
                        <div className={`text-[11px] font-medium tabular-nums ${rowMetaTone}`}>
                          {p.totalPlayed} played
                        </div>
                      </div>
                    </button>
                  );
                }

                return (
                  <div
                    key={p.playerId}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold truncate">{p.name}</div>
                      <div className={`text-xs mt-0.5 tabular-nums ${rowMetaTone}`}>
                        {parts.join(' · ')}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-extrabold tabular-nums">
                        {p.gamesWon} games won
                      </div>
                      <div className={`text-[11px] font-medium tabular-nums ${rowMetaTone}`}>
                        {p.totalPlayed} played
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Copy Wrap-Up & Delete Archive Actions */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => onCopyRecap(buildSeasonWrapUpText(displayTeamName, season), 'Season recap')}
            {...btnProps('primary', 'md', 'w-full')}
          >
            <Copy className="w-4 h-4" />
            <span>Copy Season Recap for Parents</span>
          </button>

          {canEdit && onDeleteArchivedSeason && (
            <div className="flex justify-center pt-1">
              {confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    {...btnProps('secondary', 'sm')}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteArchivedSeason(season.id);
                      onBack();
                    }}
                    {...btnProps('destructive', 'sm')}
                  >
                    <Trash className="w-3.5 h-3.5" />
                    <span>Confirm Delete Archive</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="text-xs font-bold text-rose-500 hover:underline px-3 py-1.5"
                >
                  Delete Archived Season
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
