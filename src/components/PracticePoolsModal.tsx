import { useMemo, useState } from 'react';
import type {
  AppTheme,
  MatchplayDefaultFormat,
  MatchplayPoolStyle,
  Player,
  Team,
  UiStyles
} from '../types';
import {
  assignSuggestedPracticePools,
  comparePoolNames,
  describePracticePoolPlan,
  formatPracticeScheduleLine,
  getPoolLetterName,
  getPracticeRoundTimes,
  suggestPracticeGroupPlan
} from '../utils/practicePools';
import { useDialogFocus } from '../utils/uiHelpers';
import { Plus, Sparkles, X } from './Icons';
import { InlineMeta } from './InlineMeta';

interface PracticePoolsModalProps {
  activeTeam: Team;
  defaultPoolStyle?: MatchplayPoolStyle;
  defaultFormat?: MatchplayDefaultFormat;
  preferredGroupSize?: number;
  maxCourts?: number;
  initialTargetGroupCount?: number | null;
  onPoolStyleChange?: (style: MatchplayPoolStyle) => void;
  onTargetGroupCountChange?: (count: number | null) => void;
  onApplyPools: (
    updatedPlayers: Player[],
    poolFormats: Record<string, 'Doubles' | 'Singles'>
  ) => void;
  onClose: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function PracticePoolsModal({
  activeTeam,
  defaultPoolStyle = 'by-squad',
  defaultFormat = 'Doubles',
  preferredGroupSize = 4,
  maxCourts = 0,
  initialTargetGroupCount = null,
  onPoolStyleChange,
  onTargetGroupCountChange,
  onApplyPools,
  onClose,
  isDarkMode,
  theme,
  ui
}: PracticePoolsModalProps) {
  const { cardSurface, mutedSurface, subtleText, borderLineClass, btnProps } = ui;
  const scheduleLine = formatPracticeScheduleLine(activeTeam);
  const roundCount = getPracticeRoundTimes(activeTeam).roundCount;
  const [selectedStyle, setSelectedStyle] = useState<MatchplayPoolStyle>(defaultPoolStyle);
  const [targetGroupCount, setTargetGroupCount] = useState<number | null>(initialTargetGroupCount);
  const [isDirty, setIsDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const requestClose = () => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  const dialogRef = useDialogFocus(requestClose);

  const [draftPlayers, setDraftPlayers] = useState<Player[]>(() => {
    const inPlayers = activeTeam.players.filter((p) => p.status === 'in');
    const anyAssigned = inPlayers.some((p) => Boolean(p.practicePool?.trim()));
    return anyAssigned
      ? activeTeam.players.map((p) => ({ ...p }))
      : assignSuggestedPracticePools(activeTeam.players, defaultPoolStyle, {
          targetGroupCount: initialTargetGroupCount,
          preferredGroupSize,
          maxCourts,
          defaultFormat
        });
  });

  const [extraPools, setExtraPools] = useState<string[]>([]);

  const [poolFormats, setPoolFormats] = useState<Record<string, 'Doubles' | 'Singles'>>(() => {
    const map: Record<string, 'Doubles' | 'Singles'> = {};
    activeTeam.courts.forEach((c) => {
      if (!c.poolName?.trim() || !c.slots.some(Boolean)) return;
      const name = c.poolName.trim();
      if (!(name in map)) {
        map[name] = c.type === 'Singles' ? 'Singles' : 'Doubles';
      } else if (c.type !== 'Singles') {
        map[name] = 'Doubles';
      }
    });
    return map;
  });

  const inPlayers = useMemo(
    () => draftPlayers.filter((p) => p.status === 'in'),
    [draftPlayers]
  );

  const suggestion = useMemo(
    () =>
      suggestPracticeGroupPlan(inPlayers.length, {
        defaultFormat,
        preferredGroupSize,
        maxCourts,
        targetGroupCount
      }),
    [inPlayers.length, defaultFormat, preferredGroupSize, maxCourts, targetGroupCount]
  );

  const poolNames = useMemo(() => {
    const names = new Set<string>(extraPools);
    inPlayers.forEach((p) => {
      if (p.practicePool?.trim()) names.add(p.practicePool.trim());
    });
    if (names.size === 0 && inPlayers.length > 0) {
      names.add('Group A');
    }
    return Array.from(names).sort(comparePoolNames);
  }, [inPlayers, extraPools]);

  const playersByPool = useMemo(() => {
    const map: Record<string, Player[]> = {};
    poolNames.forEach((name) => {
      map[name] = [];
    });
    inPlayers.forEach((p) => {
      const assigned = (p.practicePool || '').trim() || poolNames[0] || 'Group A';
      if (!map[assigned]) map[assigned] = [];
      map[assigned].push(p);
    });
    return map;
  }, [inPlayers, poolNames]);

  const movePlayerToPool = (playerId: string, targetPool: string) => {
    setIsDirty(true);
    setDraftPlayers((prev) =>
      prev.map((p) => (p.id === playerId ? { ...p, practicePool: targetPool } : p))
    );
  };

  const regroupPlayers = (mode: MatchplayPoolStyle, nextGroupCount: number | null) => {
    setIsDirty(true);
    setExtraPools([]);
    setDraftPlayers((prev) =>
      assignSuggestedPracticePools(prev, mode, {
        targetGroupCount: nextGroupCount,
        preferredGroupSize,
        maxCourts,
        defaultFormat
      })
    );
  };

  const handleAutoGroup = (mode: MatchplayPoolStyle) => {
    setSelectedStyle(mode);
    regroupPlayers(mode, targetGroupCount);
  };

  const handleSetGroupCount = (nextCount: number | null) => {
    setTargetGroupCount(nextCount);
    regroupPlayers(selectedStyle, nextCount);
  };

  const handleAddPool = () => {
    for (let i = 0; i < 12; i++) {
      const candidate = getPoolLetterName(i);
      if (!poolNames.includes(candidate)) {
        setIsDirty(true);
        setExtraPools((prev) => [...prev, candidate]);
        return;
      }
    }
  };

  const togglePoolFormat = (poolName: string) => {
    setIsDirty(true);
    setPoolFormats((prev) => {
      const current = prev[poolName] || defaultFormat;
      return {
        ...prev,
        [poolName]: current === 'Singles' ? 'Doubles' : 'Singles'
      };
    });
  };

  const totalPlayablePools = poolNames.filter((name) => (playersByPool[name]?.length || 0) >= 2).length;
  const activeGroupCount = Math.max(1, poolNames.length);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="practice-pools-title"
    >
      <div aria-hidden="true" className="fixed inset-0 hidden sm:block" onClick={requestClose} />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`relative z-10 w-full h-[100dvh] sm:h-auto sm:max-h-[min(88vh,calc(100dvh-2rem))] sm:max-w-xl sm:rounded-3xl border shadow-2xl flex flex-col overflow-hidden outline-none ${cardSurface}`}
      >
        {/* Header */}
        <div className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${borderLineClass}`}>
          <div className="min-w-0">
            <h2 id="practice-pools-title" className="text-base font-black tracking-tight">
              Matchplay Groups
            </h2>
            <InlineMeta
              parts={[
                `${inPlayers.length} IN`,
                ...(inPlayers.length >= 2
                  ? [`Suggested: ${suggestion.suggestedGroups} ${suggestion.suggestedGroups === 1 ? 'group' : 'groups'}`]
                  : []),
                scheduleLine
              ]}
              className={`text-xs font-semibold mt-0.5 leading-snug tabular-nums ${subtleText}`}
            />
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close groups setup"
            {...btnProps('secondary', 'icon')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {confirmDiscard && (
          <div
            role="alert"
            className={`px-5 py-2.5 border-b flex items-center justify-between gap-2 text-xs font-bold shrink-0 ${
              isDarkMode
                ? 'bg-amber-500/15 border-amber-400/30 text-amber-100'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <span>Discard unsaved group changes?</span>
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

        {/* Quick Preset & Group Count Strip */}
        <div className={`px-5 py-3 border-b space-y-2.5 shrink-0 ${borderLineClass} ${mutedSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleAutoGroup('by-squad')}
                {...btnProps(selectedStyle === 'by-squad' ? 'primary' : 'secondary', 'sm')}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Group by Squad</span>
              </button>
              <button
                type="button"
                onClick={() => handleAutoGroup('mix-all')}
                {...btnProps(selectedStyle === 'mix-all' ? 'primary' : 'secondary', 'sm')}
              >
                <span>Mix All</span>
              </button>
            </div>
            <button
              type="button"
              onClick={handleAddPool}
              {...btnProps('secondary', 'sm')}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Group</span>
            </button>
          </div>

          {inPlayers.length >= 2 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                Suggested for {inPlayers.length} IN:{' '}
                <strong className={isDarkMode ? 'text-slate-100' : 'text-slate-900'}>
                  {suggestion.suggestedGroups}{' '}
                  {suggestion.suggestedGroups === 1 ? 'group' : 'groups'}
                </strong>
                {targetGroupCount !== null && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      onClick={() => handleSetGroupCount(null)}
                      className="font-extrabold underline underline-offset-2 hover:opacity-80"
                    >
                      Auto
                    </button>
                  </>
                )}
              </div>

              <div
                role="group"
                aria-label="Target number of groups"
                className={`h-8 rounded-lg border inline-flex items-center overflow-hidden ${
                  isDarkMode
                    ? 'bg-slate-900 border-slate-700 text-white'
                    : 'bg-white border-slate-200 text-slate-900'
                }`}
              >
                <button
                  type="button"
                  aria-label="Fewer groups"
                  disabled={activeGroupCount <= 1}
                  onClick={() => handleSetGroupCount(Math.max(1, activeGroupCount - 1))}
                  className={`w-8 h-full inline-flex items-center justify-center text-sm font-black transition disabled:opacity-30 ${
                    isDarkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                  }`}
                >
                  −
                </button>
                <span className="px-2.5 text-xs font-extrabold tabular-nums select-none">
                  {activeGroupCount} {activeGroupCount === 1 ? 'Group' : 'Groups'}
                </span>
                <button
                  type="button"
                  aria-label="More groups"
                  disabled={activeGroupCount >= suggestion.maxPlayableGroups}
                  onClick={() =>
                    handleSetGroupCount(
                      Math.min(suggestion.maxPlayableGroups, activeGroupCount + 1)
                    )
                  }
                  className={`w-8 h-full inline-flex items-center justify-center text-sm font-black transition disabled:opacity-30 ${
                    isDarkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                  }`}
                >
                  +
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Group List */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3.5">
          {inPlayers.length < 2 ? (
            <div className={`rounded-2xl border p-6 text-center space-y-1.5 ${mutedSurface}`}>
              <p className="text-sm font-extrabold">Need at least 2 players checked IN</p>
              <p className={`text-xs font-semibold ${subtleText}`}>
                Mark players IN on Check-In, then build your matchplay groups here.
              </p>
            </div>
          ) : (
            poolNames.map((poolName) => {
              const members = playersByPool[poolName] || [];
              const format: 'Doubles' | 'Singles' =
                members.length <= 3
                  ? 'Singles'
                  : (poolFormats[poolName] || defaultFormat) === 'Singles'
                    ? 'Singles'
                    : 'Doubles';
              const canToggleFormat = members.length >= 4;

              return (
                <section
                  key={poolName}
                  className={`rounded-2xl border overflow-hidden ${mutedSurface}`}
                >
                  <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 ${borderLineClass}`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="text-xs font-black uppercase tracking-wider"
                          style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                        >
                          {poolName}
                        </span>
                        <span className={`text-xs font-bold tabular-nums ${subtleText}`}>
                          {members.length} {members.length === 1 ? 'player' : 'players'}
                        </span>
                      </div>
                      <p className={`text-[11px] font-semibold mt-0.5 ${subtleText}`}>
                        {describePracticePoolPlan(members.length, format, roundCount)}
                      </p>
                    </div>

                    {canToggleFormat && (
                      <button
                        type="button"
                        onClick={() => togglePoolFormat(poolName)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold transition shrink-0 ${
                          isDarkMode
                            ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {format}
                      </button>
                    )}
                  </div>

                  {members.length === 0 ? (
                    <div className={`px-3.5 py-3 text-xs font-semibold ${subtleText}`}>
                      Tap a group button on any player below to move them here.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                      {members.map((player) => (
                        <div
                          key={player.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold truncate">{player.name}</div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                            {poolNames.map((targetPool) => {
                              const active = targetPool === poolName;
                              const shortLabel = targetPool.replace(/^(?:Group|Pool)\s+/i, '');
                              return (
                                <button
                                  key={targetPool}
                                  type="button"
                                  aria-label={`Move ${player.name} to ${targetPool}`}
                                  aria-pressed={active}
                                  onClick={() => movePlayerToPool(player.id, targetPool)}
                                  className={`min-w-[28px] h-7 px-1.5 rounded-lg text-[11px] font-extrabold transition ${
                                    active
                                      ? 'shadow-xs'
                                      : isDarkMode
                                        ? 'bg-slate-900/70 text-slate-400 hover:text-white hover:bg-slate-800'
                                        : 'bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200'
                                  }`}
                                  style={
                                    active
                                      ? isDarkMode
                                        ? { backgroundColor: theme.accent400, color: theme.accentText }
                                        : { backgroundColor: theme.dark900, color: theme.accent400 }
                                      : undefined
                                  }
                                >
                                  {shortLabel}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className={`px-5 py-3.5 border-t flex items-center justify-between gap-3 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))] ${borderLineClass}`}>
          <span className={`text-xs font-semibold leading-snug ${subtleText}`}>
            Each group keeps its own court {roundCount === 1 ? 'for the round' : `all ${roundCount} rounds`}
          </span>
          <button
            type="button"
            disabled={totalPlayablePools === 0}
            onClick={() => {
              const resolvedFormats: Record<string, 'Doubles' | 'Singles'> = {};
              poolNames.forEach((name) => {
                const members = playersByPool[name] || [];
                resolvedFormats[name] =
                  members.length <= 3
                    ? 'Singles'
                    : (poolFormats[name] || defaultFormat) === 'Singles'
                      ? 'Singles'
                      : 'Doubles';
              });
              onPoolStyleChange?.(selectedStyle);
              onTargetGroupCountChange?.(targetGroupCount);
              onApplyPools(draftPlayers, resolvedFormats);
              onClose();
            }}
            {...btnProps('primary', 'md', 'shrink-0 whitespace-nowrap disabled:opacity-45')}
          >
            <Sparkles className="w-4 h-4" />
            <span>Build {roundCount} {roundCount === 1 ? 'Round' : 'Rounds'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
