import { useMemo } from 'react';
import type {
  AppTheme,
  MatchplayDefaultFormat,
  MatchplayPoolStyle,
  MatchplayPreset,
  Team,
  UiStyles
} from '../types';
import {
  assignSuggestedPracticePools,
  comparePoolNames,
  describePracticePoolPlan,
  getPracticeRoundTimes,
  suggestPracticeGroupPlan
} from '../utils/practicePools';
import { Check, Sparkles, Users } from './Icons';

interface MatchplayStagingViewProps {
  activeTeam: Team;
  matchplayPreset: MatchplayPreset;
  targetGroupCount: number | null;
  onChangeTargetGroupCount: (count: number | null) => void;
  onUpdateMatchplayPreset?: (patch: Partial<MatchplayPreset>) => void;
  onUpdateRoundCount?: (count: 1 | 2 | 3) => void;
  onBuildOrderOfPlay: () => void;
  onCustomizeGroups: () => void;
  onOpenCheckIn?: () => void;
  isWorkspaceOwner?: boolean;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function MatchplayStagingView({
  activeTeam,
  matchplayPreset,
  targetGroupCount,
  onChangeTargetGroupCount,
  onUpdateMatchplayPreset,
  onUpdateRoundCount,
  onBuildOrderOfPlay,
  onCustomizeGroups,
  onOpenCheckIn,
  isWorkspaceOwner = true,
  isDarkMode,
  theme,
  ui
}: MatchplayStagingViewProps) {
  const { cardSurface, mutedSurface, subtleText, borderLineClass, segmentedTrack, segmentedTabProps, btnProps } = ui;

  const totalPlayers = activeTeam.players.length;
  const inPlayers = useMemo(
    () => activeTeam.players.filter((p) => p.status === 'in'),
    [activeTeam.players]
  );
  const pendingCount = useMemo(
    () => activeTeam.players.filter((p) => p.status === 'pending').length,
    [activeTeam.players]
  );
  const outCount = useMemo(
    () => activeTeam.players.filter((p) => p.status === 'out').length,
    [activeTeam.players]
  );

  const inCount = inPlayers.length;
  const respondedCount = inCount + outCount;
  const inPct = totalPlayers > 0 ? Math.round((inCount / totalPlayers) * 100) : 0;
  const outPct = totalPlayers > 0 ? Math.round((outCount / totalPlayers) * 100) : 0;

  const times = getPracticeRoundTimes(activeTeam);
  const roundCount = times.roundCount;
  const poolStyle: MatchplayPoolStyle =
    matchplayPreset.poolStyle === 'mix-all' ? 'mix-all' : 'by-squad';
  const defaultFormat: MatchplayDefaultFormat =
    matchplayPreset.defaultFormat === 'Singles' ? 'Singles' : 'Doubles';
  const maxCourts =
    typeof matchplayPreset.maxCourts === 'number' && matchplayPreset.maxCourts > 0
      ? matchplayPreset.maxCourts
      : 0;
  const preferredGroupSize =
    typeof matchplayPreset.preferredGroupSize === 'number' &&
    matchplayPreset.preferredGroupSize >= 2 &&
    matchplayPreset.preferredGroupSize <= 8
      ? matchplayPreset.preferredGroupSize
      : 4;

  const suggestedPlan = useMemo(
    () =>
      suggestPracticeGroupPlan(inCount, {
        defaultFormat,
        preferredGroupSize,
        maxCourts
      }),
    [inCount, defaultFormat, preferredGroupSize, maxCourts]
  );

  const plan = useMemo(
    () =>
      suggestPracticeGroupPlan(inCount, {
        defaultFormat,
        preferredGroupSize,
        maxCourts,
        targetGroupCount
      }),
    [inCount, defaultFormat, preferredGroupSize, maxCourts, targetGroupCount]
  );

  const hasGroupsSet =
    typeof targetGroupCount === 'number' && targetGroupCount > 0 && inCount >= 2;

  const previewGroups = useMemo(() => {
    if (!hasGroupsSet) return [];
    const assigned = assignSuggestedPracticePools(activeTeam.players, poolStyle, {
      targetGroupCount: plan.effectiveGroups,
      preferredGroupSize,
      maxCourts,
      defaultFormat,
      deterministic: true
    });
    const byPool = new Map<string, typeof assigned>();
    assigned
      .filter((p) => p.status === 'in')
      .forEach((p) => {
        const key = (p.practicePool || '').trim() || 'Group A';
        if (!byPool.has(key)) byPool.set(key, []);
        byPool.get(key)!.push(p);
      });
    return Array.from(byPool.keys())
      .sort(comparePoolNames)
      .map((name, idx) => {
        const members = byPool.get(name) || [];
        const fmt: MatchplayDefaultFormat = members.length <= 3 ? 'Singles' : defaultFormat;
        const allocatedCourts = maxCourts > 0 ? plan.poolCourtCaps[idx] : undefined;
        return {
          name,
          members,
          format: fmt,
          planLine: describePracticePoolPlan(members.length, fmt, roundCount, allocatedCourts)
        };
      });
  }, [
    activeTeam.players,
    hasGroupsSet,
    poolStyle,
    plan.effectiveGroups,
    plan.poolCourtCaps,
    preferredGroupSize,
    maxCourts,
    defaultFormat,
    roundCount
  ]);

  const isRollCallComplete = totalPlayers > 0 && pendingCount === 0;
  const hasEnoughPlayers = inCount >= 2;
  const canBuild = hasEnoughPlayers && hasGroupsSet;

  const stepperShellClass = `h-[38px] w-full rounded-xl border flex items-center justify-between overflow-hidden ${
    isDarkMode
      ? 'bg-slate-900/80 border-slate-700/90 text-white'
      : 'bg-white border-slate-200 text-slate-900'
  }`;
  const stepperBtnClass = `w-10 h-full flex items-center justify-center text-base font-black transition active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed ${
    isDarkMode ? 'hover:bg-slate-800 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
  }`;

  return (
    <div className="lg:p-6 xl:p-8 flex flex-col gap-4 max-w-4xl">
      {/* 1. ROLL-CALL READINESS CARD */}
      <section className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${cardSurface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isRollCallComplete
                    ? 'bg-emerald-500'
                    : inCount >= 2
                      ? 'bg-amber-400'
                      : isDarkMode
                        ? 'bg-slate-500'
                        : 'bg-slate-400'
                }`}
              />
              <h3 className="text-sm sm:text-base font-black tracking-tight">
                {isRollCallComplete ? 'Check-In Complete' : 'Check-In in Progress'}
              </h3>
            </div>
            <p className={`text-xs font-medium leading-relaxed ${subtleText}`}>
              {inCount < 2
                ? 'Check in at least 2 players before building the order of play. Empty match slots stay hidden until you are ready.'
                : pendingCount > 0
                  ? `${pendingCount} ${pendingCount === 1 ? 'player has' : 'players have'} not responded yet. Wait for check-in to finish, or build early with the ${inCount} checked IN.`
                  : `All ${totalPlayers} players accounted for — review your group settings below and build the order of play.`}
            </p>
          </div>

          {onOpenCheckIn && (
            <button
              type="button"
              onClick={onOpenCheckIn}
              {...btnProps('secondary', 'sm', 'shrink-0')}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{pendingCount > 0 ? 'Update Check-In' : 'Open Check-In'}</span>
            </button>
          )}
        </div>

        {/* Counts + Progress Bar */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold tabular-nums">
            <div className="flex items-center gap-3">
              <span className={isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}>
                {inCount} IN
              </span>
              <span className={isDarkMode ? 'text-amber-300' : 'text-amber-700'}>
                {pendingCount} Pending
              </span>
              <span className={subtleText}>{outCount} OUT</span>
            </div>
            <span className={`font-semibold ${subtleText}`}>
              {respondedCount} of {totalPlayers} responded
            </span>
          </div>

          <div
            aria-hidden="true"
            className={`h-2 w-full rounded-full overflow-hidden flex ${
              isDarkMode ? 'bg-slate-800' : 'bg-slate-200/80'
            }`}
          >
            {inPct > 0 && (
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${inPct}%` }}
              />
            )}
            {outPct > 0 && (
              <div
                className={`h-full transition-all duration-300 ${
                  isDarkMode ? 'bg-slate-600' : 'bg-slate-400'
                }`}
                style={{ width: `${outPct}%` }}
              />
            )}
          </div>
        </div>
      </section>

      {/* 2. MATCHPLAY LINEUP SETTINGS CARD */}
      <section className={`rounded-2xl border overflow-hidden ${cardSurface}`}>
        <div className={`px-4 sm:px-5 py-3.5 border-b flex flex-wrap items-baseline justify-between gap-2 ${borderLineClass}`}>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black tracking-tight">Lineup Settings</h3>
            <p className={`text-xs font-medium mt-0.5 ${subtleText}`}>
              {hasEnoughPlayers
                ? `Suggested for ${inCount} IN: ${suggestedPlan.summary}`
                : 'Group count suggestion updates automatically as players check IN.'}
            </p>
          </div>
          {hasEnoughPlayers && (
            <span
              className={`text-xs font-extrabold tabular-nums ${
                isDarkMode ? 'text-teal-300' : 'text-teal-700'
              }`}
            >
              Suggested: {plan.suggestedGroups} {plan.suggestedGroups === 1 ? 'group' : 'groups'}
            </span>
          )}
        </div>

        <div className={`grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 ${ui.dividerClass}`}>
          {/* Number of Groups (Defaults to Not Set — coach picks or applies suggestion) */}
          <div className={`p-4 space-y-2 sm:border-b sm:border-r ${borderLineClass}`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] font-extrabold uppercase tracking-wider ${subtleText}`}>
                Groups
              </span>
              {!hasEnoughPlayers ? (
                <span className={`text-[11px] font-bold ${subtleText}`}>Waiting on IN</span>
              ) : !hasGroupsSet ? (
                <button
                  type="button"
                  onClick={() => onChangeTargetGroupCount(plan.suggestedGroups)}
                  className="text-[11px] font-extrabold underline underline-offset-2 transition hover:opacity-80"
                  style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                >
                  Use Suggested ({plan.suggestedGroups})
                </button>
              ) : (
                <div className="flex items-center gap-2.5">
                  {plan.effectiveGroups !== plan.suggestedGroups && (
                    <button
                      type="button"
                      onClick={() => onChangeTargetGroupCount(plan.suggestedGroups)}
                      className="text-[11px] font-extrabold underline underline-offset-2 transition hover:opacity-80"
                      style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                    >
                      Use Suggested ({plan.suggestedGroups})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onChangeTargetGroupCount(null)}
                    className={`text-[11px] font-extrabold underline underline-offset-2 transition hover:opacity-80 ${subtleText}`}
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            <div role="group" aria-label="Number of groups" className={stepperShellClass}>
              <button
                type="button"
                aria-label="Decrease number of groups"
                disabled={!hasGroupsSet}
                onClick={() => {
                  if (!hasGroupsSet) return;
                  if (plan.effectiveGroups <= 1) {
                    onChangeTargetGroupCount(null);
                  } else {
                    onChangeTargetGroupCount(plan.effectiveGroups - 1);
                  }
                }}
                className={stepperBtnClass}
              >
                −
              </button>
              <span
                className={`flex-1 text-center text-sm font-black tabular-nums select-none ${
                  !hasGroupsSet ? subtleText : ''
                }`}
              >
                {!hasEnoughPlayers
                  ? '—'
                  : !hasGroupsSet
                    ? 'Not set'
                    : `${plan.effectiveGroups} ${plan.effectiveGroups === 1 ? 'Group' : 'Groups'}`}
              </span>
              <button
                type="button"
                aria-label="Increase number of groups"
                disabled={
                  !hasEnoughPlayers ||
                  (hasGroupsSet && plan.effectiveGroups >= plan.maxPlayableGroups)
                }
                onClick={() => {
                  if (!hasGroupsSet) {
                    onChangeTargetGroupCount(1);
                  } else {
                    onChangeTargetGroupCount(
                      Math.min(plan.maxPlayableGroups, plan.effectiveGroups + 1)
                    );
                  }
                }}
                className={stepperBtnClass}
              >
                +
              </button>
            </div>
          </div>

          {/* Max Courts Available */}
          <div className={`p-4 space-y-2 sm:border-b ${borderLineClass}`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] font-extrabold uppercase tracking-wider ${subtleText}`}>
                Max Courts
              </span>
              {maxCourts > 0 ? (
                <div className="flex items-center gap-2">
                  {plan.cappedByCourts && (
                    <span
                      className={`text-[11px] font-extrabold ${
                        isDarkMode ? 'text-amber-300' : 'text-amber-700'
                      }`}
                    >
                      {plan.groupsExceedCourts ? 'Groups rotate' : `Capped at ${maxCourts}`}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={!isWorkspaceOwner}
                    onClick={() => onUpdateMatchplayPreset?.({ maxCourts: 0 })}
                    className={`text-[11px] font-extrabold underline underline-offset-2 transition hover:opacity-80 disabled:opacity-45 ${subtleText}`}
                  >
                    No limit
                  </button>
                </div>
              ) : (
                <span className={`text-[11px] font-bold ${subtleText}`}>No court cap</span>
              )}
            </div>

            <div role="group" aria-label="Max courts available" className={stepperShellClass}>
              <button
                type="button"
                aria-label="Decrease max courts"
                disabled={!isWorkspaceOwner || maxCourts <= 0}
                onClick={() =>
                  onUpdateMatchplayPreset?.({ maxCourts: Math.max(0, maxCourts - 1) })
                }
                className={stepperBtnClass}
              >
                −
              </button>
              <span className="flex-1 text-center text-sm font-black tabular-nums select-none">
                {maxCourts === 0
                  ? 'Any'
                  : `${maxCourts} ${maxCourts === 1 ? 'Court' : 'Courts'}`}
              </span>
              <button
                type="button"
                aria-label="Increase max courts"
                disabled={!isWorkspaceOwner || maxCourts >= 12}
                onClick={() =>
                  onUpdateMatchplayPreset?.({ maxCourts: Math.min(12, maxCourts + 1) })
                }
                className={stepperBtnClass}
              >
                +
              </button>
            </div>
          </div>

          {/* Grouping Style */}
          <div className={`p-4 space-y-2 sm:border-r ${borderLineClass}`}>
            <span className={`block text-[11px] font-extrabold uppercase tracking-wider ${subtleText}`}>
              Grouping Style
            </span>
            <div className={`grid grid-cols-2 p-1 rounded-xl gap-1 ${segmentedTrack}`}>
              {(
                [
                  ['by-squad', 'By Squad'],
                  ['mix-all', 'Mix All']
                ] as Array<[MatchplayPoolStyle, string]>
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  disabled={!isWorkspaceOwner}
                  onClick={() => onUpdateMatchplayPreset?.({ poolStyle: id })}
                  {...segmentedTabProps(
                    poolStyle === id,
                    'py-1.5 text-xs whitespace-nowrap disabled:opacity-50'
                  )}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Default Format & Rounds */}
          <div className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] font-extrabold uppercase tracking-wider ${subtleText}`}>
                Format &amp; Rounds
              </span>
              <span className={`text-[11px] font-bold tabular-nums ${subtleText}`}>
                {times.roundDurationMinutes} min each
              </span>
            </div>
            <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)] gap-2">
              <div className={`grid grid-cols-2 p-1 rounded-xl gap-1 ${segmentedTrack}`}>
                {(['Doubles', 'Singles'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    disabled={!isWorkspaceOwner}
                    onClick={() => onUpdateMatchplayPreset?.({ defaultFormat: fmt })}
                    {...segmentedTabProps(
                      defaultFormat === fmt,
                      'py-1 text-xs whitespace-nowrap disabled:opacity-50'
                    )}
                  >
                    {fmt}
                  </button>
                ))}
              </div>

              <div role="group" aria-label="Number of rounds" className={stepperShellClass}>
                <button
                  type="button"
                  aria-label="Decrease rounds"
                  disabled={!isWorkspaceOwner || roundCount <= 1}
                  onClick={() => {
                    const next = Math.max(1, roundCount - 1) as 1 | 2 | 3;
                    onUpdateRoundCount?.(next);
                  }}
                  className={stepperBtnClass}
                >
                  −
                </button>
                <span className="flex-1 text-center text-xs font-black tabular-nums select-none">
                  {roundCount} {roundCount === 1 ? 'Rd' : 'Rds'}
                </span>
                <button
                  type="button"
                  aria-label="Increase rounds"
                  disabled={!isWorkspaceOwner || roundCount >= 3}
                  onClick={() => {
                    const next = Math.min(3, roundCount + 1) as 1 | 2 | 3;
                    onUpdateRoundCount?.(next);
                  }}
                  className={stepperBtnClass}
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. PLANNED GROUPS PREVIEW (ONLY SHOWN ONCE GROUPS ARE SET) */}
      {canBuild && previewGroups.length > 0 && (
        <section className={`rounded-2xl border overflow-hidden ${cardSurface}`}>
          <div className={`px-4 sm:px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 ${borderLineClass}`}>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black tracking-tight">Planned Groups</h3>
              <p className={`text-xs font-medium mt-0.5 tabular-nums ${subtleText}`}>
                {previewGroups.length} {previewGroups.length === 1 ? 'group' : 'groups'} ·{' '}
                {plan.courtsNeeded} {plan.courtsNeeded === 1 ? 'court' : 'courts'}
                {plan.groupsExceedCourts ? ' (groups rotate)' : ''} · {roundCount}{' '}
                {roundCount === 1 ? 'round' : 'rounds'}
              </p>
            </div>
            <button
              type="button"
              onClick={onCustomizeGroups}
              {...btnProps('secondary', 'sm', 'shrink-0')}
            >
              Customize Players
            </button>
          </div>

          <div className={`divide-y md:divide-y-0 md:grid md:grid-cols-2 ${ui.dividerClass} ${mutedSurface}`}>
            {previewGroups.map((group, gIdx) => (
              <div
                key={group.name}
                className={`p-4 space-y-1.5 ${
                  previewGroups.length > 1
                    ? `md:border-b ${gIdx % 2 === 0 ? 'md:border-r' : ''} ${borderLineClass}`
                    : ''
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="text-xs font-black uppercase tracking-wider shrink-0"
                      style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                    >
                      {group.name}
                    </span>
                    <span className={`text-xs font-bold tabular-nums ${subtleText}`}>
                      {group.members.length} {group.members.length === 1 ? 'player' : 'players'}
                    </span>
                  </div>
                  <span className={`text-[11px] font-bold shrink-0 ${subtleText}`}>
                    {group.format}
                  </span>
                </div>

                <p className={`text-[11px] font-semibold leading-snug ${subtleText}`}>
                  {group.planLine}
                </p>

                <p className="text-xs font-semibold leading-relaxed pt-0.5">
                  {group.members.map((p) => p.name).join(', ')}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. PRIMARY ACTION BAR */}
      <div
        className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${cardSurface}`}
      >
        <div className="flex items-start gap-2 min-w-0">
          <Check
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              canBuild
                ? isDarkMode
                  ? 'text-emerald-400'
                  : 'text-emerald-600'
                : subtleText
            }`}
          />
          <p className={`text-xs font-medium leading-snug ${subtleText}`}>
            {!hasEnoughPlayers
              ? 'Mark at least 2 players IN on Check-In to unlock group setup.'
              : !hasGroupsSet
                ? `Apply the suggested ${plan.suggestedGroups} ${plan.suggestedGroups === 1 ? 'group' : 'groups'} for ${inCount} IN, or pick a custom count above.`
                : `Ready to build ${roundCount} ${roundCount === 1 ? 'round' : 'rounds'} across ${plan.effectiveGroups} ${plan.effectiveGroups === 1 ? 'group' : 'groups'}.`}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasEnoughPlayers && !hasGroupsSet ? (
            <button
              type="button"
              onClick={() => onChangeTargetGroupCount(plan.suggestedGroups)}
              {...btnProps('primary', 'md', 'flex-1 sm:flex-none whitespace-nowrap')}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>
                Use Suggested ({plan.suggestedGroups} {plan.suggestedGroups === 1 ? 'Group' : 'Groups'})
              </span>
            </button>
          ) : (
            <>
              {canBuild && (
                <button
                  type="button"
                  onClick={onCustomizeGroups}
                  {...btnProps('secondary', 'md', 'flex-1 sm:flex-none whitespace-nowrap')}
                >
                  Edit Groups
                </button>
              )}
              <button
                type="button"
                disabled={!canBuild}
                onClick={onBuildOrderOfPlay}
                {...btnProps(
                  'primary',
                  'md',
                  'flex-1 sm:flex-none whitespace-nowrap disabled:opacity-45'
                )}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  Build {roundCount} {roundCount === 1 ? 'Round' : 'Rounds'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
