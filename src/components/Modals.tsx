import { useEffect, useRef, useState } from 'react';
import type { TouchEvent as ReactTouchEvent } from 'react';
import type { AppTheme, Court, MatchHistoryEntry, PlayerStats, SlotRef, Team, UiStyles } from '../types';
import {
  computeScorecardTotals,
  formatCourtMatchup,
  formatLoggedAttribution,
  getShortCoachName,
  isLoggedByOtherCoach,
  isTeamInPracticeMode,
  splitCourtSides,
  teamHasLoggableActivity
} from '../utils/teamHelpers';
import { formatPracticeRoundStamp } from '../utils/practicePools';
import { useDialogFocus } from '../utils/uiHelpers';
import { ArrowLeftRight, Check, MessageSquare, Search, X } from './Icons';

function useSwipeToDismiss(onClose: () => void) {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const startRef = useRef<{ x: number; y: number; time: number; locked: 'vertical' | 'ignore' | null } | null>(null);

  const onTouchStart = (e: ReactTouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, textarea, select, a')) return;
    const t = e.touches[0];
    startRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), locked: null };
  };

  const onTouchMove = (e: ReactTouchEvent<HTMLElement>) => {
    const start = startRef.current;
    if (!start || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
      if (dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        start.locked = 'vertical';
        setIsDragging(true);
      } else {
        start.locked = 'ignore';
        return;
      }
    }

    if (start.locked === 'vertical') {
      setDragY(Math.max(0, dy));
    }
  };

  const finishDrag = () => {
    const start = startRef.current;
    startRef.current = null;
    if (!start || start.locked !== 'vertical') {
      setIsDragging(false);
      setDragY(0);
      return;
    }
    const elapsed = Date.now() - start.time;
    const shouldClose = dragY >= 80 || (dragY >= 36 && elapsed < 220);
    setIsDragging(false);
    setDragY(0);
    if (shouldClose) {
      onClose();
    }
  };

  return {
    dragY,
    isDragging,
    swipeHandleProps: {
      onTouchStart,
      onTouchMove,
      onTouchEnd: finishDrag,
      onTouchCancel: () => {
        startRef.current = null;
        setIsDragging(false);
        setDragY(0);
      }
    }
  };
}

function BottomSheetGrabBar() {
  return (
    <div
      aria-hidden="true"
      className="sm:hidden phone-landscape:hidden -mt-1.5 pb-1 flex justify-center touch-none cursor-grab active:cursor-grabbing"
    >
      <span className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
    </div>
  );
}

export interface WrapUpWeekOptions {
  logBeforeReset: boolean;
  loadNextScheduled: boolean;
}

interface ResetWeekModalProps {
  teams: Team[];
  selectedResetTeamIds: Set<string>;
  setSelectedResetTeamIds: (ids: Set<string>) => void;
  toggleResetTeamSelection: (teamId: string) => void;
  sessionLoggedTeamIds: Set<string>;
  loggedMatchByTeamId?: Record<string, MatchHistoryEntry>;
  currentUserUid?: string | null;
  confirmFullReset: (options: WrapUpWeekOptions) => void;
  onClose: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}


export function ResetWeekModal({
  teams,
  selectedResetTeamIds,
  setSelectedResetTeamIds,
  toggleResetTeamSelection,
  sessionLoggedTeamIds,
  loggedMatchByTeamId,
  currentUserUid,
  confirmFullReset,
  onClose,
  isDarkMode,
  theme,
  ui
}: ResetWeekModalProps) {
  const { cardSurface, mutedSurface, subtleText, borderLineClass, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);
  const { dragY, isDragging, swipeHandleProps } = useSwipeToDismiss(onClose);
  const [logBeforeReset, setLogBeforeReset] = useState(true);
  const [loadNextScheduled, setLoadNextScheduled] = useState(true);

  const selectedTeams = teams.filter((t) => selectedResetTeamIds.has(t.id));
  const practiceTeams = selectedTeams.filter((t) => isTeamInPracticeMode(t));
  const allSelectedPractice =
    selectedTeams.length > 0 && practiceTeams.length === selectedTeams.length;
  const unloggedTeams = selectedTeams.filter(
    (t) => !sessionLoggedTeamIds.has(t.id) && teamHasLoggableActivity(t)
  );
  const selectedLoggedEntries = selectedTeams
    .map((t) => ({ team: t, entry: loggedMatchByTeamId?.[t.id] }))
    .filter((x): x is { team: Team; entry: MatchHistoryEntry } => Boolean(x.entry));
  const scheduledTeams = selectedTeams.filter(
    (t) => !isTeamInPracticeMode(t) && (t.schedule?.length || 0) > 0
  );

  const willLog = logBeforeReset && unloggedTeams.length > 0;
  const willLoadNext = loadNextScheduled && scheduledTeams.length > 0;

  const alreadyLoggedMessage = (() => {
    if (allSelectedPractice) {
      return 'Matchplay — clears courts & roll call without logging to JTT history.';
    }
    if (selectedLoggedEntries.length === 1) {
      return `${formatLoggedAttribution(selectedLoggedEntries[0].entry, currentUserUid)} — safe to reset.`;
    }
    if (selectedLoggedEntries.length > 1) {
      const otherCoachNames = Array.from(
        new Set(
          selectedLoggedEntries
            .filter(({ entry }) => isLoggedByOtherCoach(entry, currentUserUid))
            .map(({ entry }) => getShortCoachName(entry.loggedByName))
        )
      );
      if (otherCoachNames.length > 0) {
        return `Already logged to History (including by ${otherCoachNames.join(', ')}) — safe to reset.`;
      }
      return 'Already logged to History — safe to reset.';
    }
    if (selectedTeams.some((t) => sessionLoggedTeamIds.has(t.id))) {
      return 'Already logged to History — safe to reset.';
    }
    return 'No unlogged match results to save.';
  })();

  const confirmLabel =
    willLog && willLoadNext
      ? 'Log & Load Next'
      : willLog
        ? 'Log & Reset'
        : willLoadNext
          ? 'Reset & Load Next'
          : allSelectedPractice
            ? 'Clear Matchplay'
            : 'Reset';

  const usePrimaryConfirm = willLog || willLoadNext;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center phone-landscape:items-center justify-center p-3 pb-[calc(0.75rem+max(1.25rem,env(safe-area-inset-bottom)))] sm:pb-3 phone-landscape:pb-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-modal-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
        className={`w-full max-w-md phone-landscape:max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-3xl phone-landscape:rounded-2xl border shadow-2xl p-5 phone-landscape:p-4 space-y-4 phone-landscape:space-y-3 outline-none ${
          isDragging ? '' : 'transition-transform duration-200 ease-out'
        } ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div {...swipeHandleProps} className="space-y-2">
          <BottomSheetGrabBar />
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 id="reset-modal-title" className="text-lg font-black tracking-tight">
                {allSelectedPractice ? 'Reset Matchplay' : 'Reset'}
              </h2>
              <p className={`text-xs sm:text-sm mt-0.5 leading-snug ${subtleText}`}>
                {allSelectedPractice
                  ? 'Clear courts, matchplay scores & roll call for your next session.'
                  : 'Log results, reset courts & roll call, and prep next week.'}
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" {...btnProps('secondary', 'icon')}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {teams.length > 1 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-extrabold uppercase tracking-wide ${subtleText}`}>
                Teams to Reset
              </span>
              <button
                type="button"
                onClick={() => setSelectedResetTeamIds(new Set(teams.map((t) => t.id)))}
                {...btnProps('secondary', 'sm')}
              >
                Select All
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {teams.map((t) => {
                const sel = selectedResetTeamIds.has(t.id);
                const logged = sessionLoggedTeamIds.has(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => toggleResetTeamSelection(t.id)}
                    {...btnProps(sel ? 'primary' : 'secondary', 'sm')}
                  >
                    <span>{t.name}</span>
                    {logged && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 1: LOG TO HISTORY */}
        {unloggedTeams.length > 0 ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={logBeforeReset}
            onClick={() => setLogBeforeReset((v) => !v)}
            className={`w-full text-left rounded-2xl border p-3.5 flex items-start gap-3 transition ${mutedSurface}`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                logBeforeReset
                  ? 'border-transparent'
                  : isDarkMode
                    ? 'border-slate-600 bg-slate-900'
                    : 'border-slate-300 bg-white'
              }`}
              style={
                logBeforeReset
                  ? { backgroundColor: isDarkMode ? theme.accent400 : theme.dark900, color: isDarkMode ? theme.accentText : '#FFFFFF' }
                  : undefined
              }
            >
              {logBeforeReset && <Check className="w-3.5 h-3.5" />}
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-sm font-extrabold leading-tight">
                Log match {unloggedTeams.length === 1 ? 'result' : 'results'} to History first
              </div>
              <div className={`text-xs space-y-0.5 ${subtleText}`}>
                {unloggedTeams.map((t) => {
                  const sc = computeScorecardTotals(t);
                  const isAway = (t.matchInfo.homeAway || 'Home') === 'Away';
                  const resultTag =
                    sc.ourGames > sc.oppGames ? 'W' : sc.ourGames < sc.oppGames ? 'L' : 'T';
                  const scoreText = isAway
                    ? 'Away · Lineup & participation'
                    : sc.hasAnyScore
                      ? `${sc.ourGames}–${sc.oppGames} (${resultTag})`
                      : 'Lineup & participation';
                  return (
                    <div key={t.id} className="truncate tabular-nums">
                      {t.name}
                      {t.matchInfo.opponent ? ` vs ${t.matchInfo.opponent}` : ''} · {scoreText}
                    </div>
                  );
                })}
              </div>
            </div>
          </button>
        ) : (
          <div className={`rounded-2xl border px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-bold ${
            allSelectedPractice
              ? isDarkMode
                ? 'bg-teal-500/12 border-teal-400/30 text-teal-200'
                : 'bg-teal-50 border-teal-200 text-teal-800'
              : isDarkMode
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}>
            <Check className="w-4 h-4 shrink-0" />
            <span>{alreadyLoggedMessage}</span>
          </div>
        )}

        {/* STEP 2: LOAD NEXT SCHEDULED MATCH (IF QUEUED) */}
        {scheduledTeams.length > 0 && (
          <button
            type="button"
            role="checkbox"
            aria-checked={loadNextScheduled}
            onClick={() => setLoadNextScheduled((v) => !v)}
            className={`w-full text-left rounded-2xl border p-3.5 flex items-start gap-3 transition ${mutedSurface}`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                loadNextScheduled
                  ? 'border-transparent'
                  : isDarkMode
                    ? 'border-slate-600 bg-slate-900'
                    : 'border-slate-300 bg-white'
              }`}
              style={
                loadNextScheduled
                  ? { backgroundColor: isDarkMode ? theme.accent400 : theme.dark900, color: isDarkMode ? theme.accentText : '#FFFFFF' }
                  : undefined
              }
            >
              {loadNextScheduled && <Check className="w-3.5 h-3.5" />}
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-sm font-extrabold leading-tight">
                Load next scheduled match
              </div>
              <div className={`text-xs space-y-0.5 ${subtleText}`}>
                {scheduledTeams.map((t) => {
                  const next = t.schedule?.[0];
                  if (!next) return null;
                  return (
                    <div key={t.id} className="truncate tabular-nums">
                      {teams.length > 1 ? `${t.name}: ` : ''}
                      {next.date || 'Date TBD'} · vs {next.opponent || 'Opponent TBD'} · {next.homeAway}
                    </div>
                  );
                })}
              </div>
            </div>
          </button>
        )}

        {/* STEP 3: CLEAR SUMMARY */}
        <div className={`rounded-2xl border p-3.5 text-xs space-y-1 ${borderLineClass} ${mutedSurface}`}>
          <div className="font-extrabold text-[13px]">
            {allSelectedPractice ? 'Resets for the next session:' : 'Resets for the new week:'}
          </div>
          <p className={`leading-relaxed ${subtleText}`}>
            {allSelectedPractice
              ? 'Keeps all club players, sets Pending, closes RSVP links, resets courts, and clears scores & session details.'
              : `Sets roster Pending, closes RSVP links, resets 2D + 2S courts, and clears scores${
                  willLoadNext ? ' — then loads your next match.' : ' and match details.'
                }`}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} {...btnProps('secondary', 'lg', 'w-full')}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => confirmFullReset({ logBeforeReset: willLog, loadNextScheduled: willLoadNext })}
            {...btnProps(usePrimaryConfirm ? 'primary' : 'destructive', 'lg', 'w-full')}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface SlotPickerModalProps {
  activeTeam: Team;
  activeSlotPicker: SlotRef;
  activeSlotCourt: Court;
  playerStats: Record<string, PlayerStats>;
  assignPlayerToSlot: (courtId: string, slotIdx: number, playerId: string) => void;
  onStartSwap?: () => void;
  onToggleCourtDefault?: () => void;
  onClose: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function SlotPickerModal({
  activeTeam,
  activeSlotPicker,
  activeSlotCourt,
  playerStats,
  assignPlayerToSlot,
  onStartSwap,
  onToggleCourtDefault,
  onClose,
  isDarkMode,
  theme,
  ui
}: SlotPickerModalProps) {
  const { cardSurface, inputSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);
  const {
    dragY: slotDragY,
    isDragging: isSlotDragging,
    swipeHandleProps: slotSwipeHandleProps
  } = useSwipeToDismiss(onClose);
  const [searchQuery, setSearchQuery] = useState('');
  const isPractice = isTeamInPracticeMode(activeTeam);
  const inPlayers = activeTeam.players.filter((p) => p.status === 'in');
  const currentPid = activeSlotCourt.slots[activeSlotPicker.slotIdx] || '';
  const waveTime = (
    activeSlotCourt.timeSlot === '1st Hr'
      ? activeTeam.matchInfo.doublesTime
      : activeTeam.matchInfo.singlesTime
  ).trim();
  const waveLabel = isPractice
    ? formatPracticeRoundStamp(activeTeam, activeSlotCourt.timeSlot, activeSlotCourt)
    : waveTime || (activeSlotCourt.timeSlot === '1st Hr' ? '1st Hr' : '2nd Hr');
  const slotSplit = splitCourtSides(activeSlotCourt, activeTeam);
  const slotSideLabel = slotSplit.isHeadToHead
    ? activeSlotPicker.slotIdx < slotSplit.sideSize
      ? ' · Side A'
      : ' · Side B'
    : '';

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredPlayers = normalizedQuery
    ? inPlayers.filter((p) => p.name.toLowerCase().includes(normalizedQuery))
    : inPlayers;

  type PickerEntry = {
    player: (typeof inPlayers)[number];
    isCurrent: boolean;
    busyCourtLabel: string | null;
    wrongWave: boolean;
    stats: PlayerStats;
  };

  const entries: PickerEntry[] = filteredPlayers.map((p) => {
    const isCurrent = p.id === currentPid;
    const busyCourt =
      !isCurrent
        ? activeTeam.courts.find(
            (c) =>
              !c.isDefaulted &&
              c.timeSlot === activeSlotCourt.timeSlot &&
              c.slots.includes(p.id)
          ) || null
        : null;
    const wrongWave =
      !isPractice &&
      ((p.availabilityWindow === '1st Hr' && activeSlotCourt.timeSlot !== '1st Hr') ||
        (p.availabilityWindow === '2nd Hr' && activeSlotCourt.timeSlot !== '2nd Hr'));
    const stats = playerStats[p.id] || { totalPlayed: 0, timesOut: 0, doubles: 0, singles: 0 };
    return {
      player: p,
      isCurrent,
      busyCourtLabel: busyCourt ? busyCourt.label : null,
      wrongWave,
      stats
    };
  });

  const availableEntries = entries
    .filter((item) => item.isCurrent || (!item.busyCourtLabel && !item.wrongWave))
    .sort((a, b) => {
      if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
      if (!isPractice) {
        if (b.stats.timesOut !== a.stats.timesOut) return b.stats.timesOut - a.stats.timesOut;
        if (a.stats.totalPlayed !== b.stats.totalPlayed) return a.stats.totalPlayed - b.stats.totalPlayed;
      }
      return a.player.name.localeCompare(b.player.name);
    });

  const busyEntries = entries.filter(
    (item) => !item.isCurrent && Boolean(item.busyCourtLabel) && !item.wrongWave
  );
  const wrongWaveEntries = entries.filter((item) => !item.isCurrent && item.wrongWave);

  const renderPickerRow = (item: PickerEntry) => {
    const { player: p, isCurrent, busyCourtLabel, wrongWave, stats: st } = item;
    const accentClass = isCurrent
      ? ''
      : wrongWave
        ? isDarkMode
          ? 'bg-rose-400/60'
          : 'bg-rose-400/75'
        : busyCourtLabel
          ? 'bg-amber-400'
          : isDarkMode
            ? 'bg-emerald-400'
            : 'bg-emerald-500';

    return (
      <button
        key={p.id}
        type="button"
        onClick={() => assignPlayerToSlot(activeSlotCourt.id, activeSlotPicker.slotIdx, p.id)}
        className={`w-full py-2.5 px-2 flex items-center justify-between gap-2.5 text-left transition rounded-xl ${
          isDarkMode ? 'hover:bg-slate-800/70 active:bg-slate-800' : 'hover:bg-slate-100/90 active:bg-slate-100'
        } ${wrongWave ? 'opacity-60' : ''}`}
      >
        <div className="min-w-0 flex-1 flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`w-1 self-stretch min-h-[24px] rounded-full shrink-0 ${accentClass}`}
            style={
              isCurrent
                ? { backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }
                : undefined
            }
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[15px] font-bold leading-snug break-words">{p.name}</span>
              {p.gender && (
                <span className={`text-xs font-bold shrink-0 ${subtleText}`}>
                  {p.gender}
                </span>
              )}
            </div>
            {p.availabilityWindow && p.availabilityWindow !== 'full' && (
              <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                <span
                  className={`text-[11px] font-bold shrink-0 ${
                    wrongWave
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-sky-600 dark:text-sky-300'
                  }`}
                >
                  {p.availabilityWindow} only
                </span>
              </div>
            )}
            {!isPractice && (
              <div className={`text-xs mt-0.5 tabular-nums ${subtleText}`}>
                Played {st.totalPlayed} · Out {st.timesOut}
              </div>
            )}
            {p.rsvpNote && (
              <div
                className={`mt-1.5 inline-flex items-start gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-semibold leading-snug max-w-full ${
                  isDarkMode
                    ? 'bg-amber-500/12 border-amber-400/30 text-amber-100'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <MessageSquare
                  className={`w-3 h-3 shrink-0 mt-0.5 ${
                    isDarkMode ? 'text-amber-300' : 'text-amber-600'
                  }`}
                />
                <span className="break-words">&ldquo;{p.rsvpNote}&rdquo;</span>
              </div>
            )}
          </div>
        </div>

        {isCurrent ? (
          <span
            className="inline-flex items-center gap-1 text-xs font-black shrink-0"
            style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
          >
            <Check className="w-3.5 h-3.5" />
            <span>Current</span>
          </span>
        ) : wrongWave ? (
          <span className="text-xs font-bold text-rose-600 dark:text-rose-400 shrink-0">
            Only {p.availabilityWindow}
          </span>
        ) : busyCourtLabel ? (
          <span className="text-xs font-bold text-amber-700 dark:text-amber-300 shrink-0 truncate max-w-[110px]">
            {busyCourtLabel}
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center phone-landscape:items-center justify-center p-3 pb-[calc(0.75rem+max(1.25rem,env(safe-area-inset-bottom)))] sm:pb-3 phone-landscape:pb-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="slot-picker-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        style={slotDragY > 0 ? { transform: `translateY(${slotDragY}px)` } : undefined}
        className={`w-full max-w-md phone-landscape:max-w-lg rounded-3xl phone-landscape:rounded-2xl border shadow-2xl p-4 space-y-3 max-h-[min(82vh,calc(100dvh-1.5rem))] flex flex-col outline-none ${
          isSlotDragging ? '' : 'transition-transform duration-200 ease-out'
        } ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div {...slotSwipeHandleProps} className="space-y-1.5 shrink-0">
          <BottomSheetGrabBar />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 id="slot-picker-title" className="text-base font-black truncate">
                Assign {activeSlotCourt.label}
                {slotSideLabel}
              </h2>
              <p className={`text-xs mt-0.5 tabular-nums truncate ${subtleText}`}>
                {waveLabel} · {inPlayers.length} IN
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close picker" {...btnProps('secondary', 'icon')}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {(currentPid || onStartSwap) && (
          <div
            className={`grid gap-2 shrink-0 ${
              currentPid && onStartSwap ? 'grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {onStartSwap && (
              <button
                type="button"
                onClick={onStartSwap}
                {...btnProps('secondary', 'md', 'w-full')}
              >
                <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                <span>Swap Spot</span>
              </button>
            )}
            {currentPid && (
              <button
                type="button"
                onClick={() => assignPlayerToSlot(activeSlotCourt.id, activeSlotPicker.slotIdx, '')}
                {...btnProps('destructive', 'md', 'w-full')}
              >
                Clear Slot
              </button>
            )}
          </div>
        )}

        {inPlayers.length >= 8 && (
          <div className="relative shrink-0">
            <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${subtleText}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search IN players..."
              aria-label="Search available players"
              className={`w-full h-10 pl-9 pr-8 rounded-xl border text-sm font-semibold ${inputSurface}`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className={`absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md inline-flex items-center justify-center ${subtleText}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="overflow-y-auto flex-1 space-y-3 min-h-0">
          {inPlayers.length === 0 ? (
            <p className={`py-6 text-center text-sm ${subtleText}`}>No players marked IN on Check-In.</p>
          ) : filteredPlayers.length === 0 ? (
            <p className={`py-6 text-center text-sm ${subtleText}`}>No matching players found.</p>
          ) : (
            <>
              {availableEntries.length > 0 && (
                <div>
                  <div className={`px-2 pb-1 text-[11px] font-extrabold uppercase tracking-wider tabular-nums ${
                    isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
                  }`}>
                    Available Now ({availableEntries.length})
                  </div>
                  <div className={`divide-y ${dividerClass}`}>
                    {availableEntries.map(renderPickerRow)}
                  </div>
                </div>
              )}

              {busyEntries.length > 0 && (
                <div className={availableEntries.length > 0 ? `pt-2.5 border-t ${borderLineClass}` : ''}>
                  <div className={`px-2 pb-1 text-[11px] font-extrabold uppercase tracking-wider tabular-nums ${
                    isDarkMode ? 'text-amber-300' : 'text-amber-700'
                  }`}>
                    Playing This {isPractice ? 'Round' : 'Hour'} ({busyEntries.length}) · Tap to Move
                  </div>
                  <div className={`divide-y ${dividerClass}`}>
                    {busyEntries.map(renderPickerRow)}
                  </div>
                </div>
              )}

              {wrongWaveEntries.length > 0 && (
                <div className={(availableEntries.length > 0 || busyEntries.length > 0) ? `pt-2.5 border-t ${borderLineClass}` : ''}>
                  <div className={`px-2 pb-1 text-[11px] font-extrabold uppercase tracking-wider tabular-nums ${subtleText}`}>
                    Unavailable This Hour ({wrongWaveEntries.length})
                  </div>
                  <div className={`divide-y ${dividerClass}`}>
                    {wrongWaveEntries.map(renderPickerRow)}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {onToggleCourtDefault && (
          <div className={`pt-2.5 border-t shrink-0 ${borderLineClass}`}>
            <button
              type="button"
              onClick={onToggleCourtDefault}
              {...btnProps('secondary', 'md', 'w-full text-rose-600 dark:text-rose-400')}
            >
              {activeSlotCourt.isDefaulted ? 'Clear Default' : 'Not Enough Players — Mark Defaulted'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface ScorecardCourtDrawerProps {
  activeTeam: Team;
  activeCourtDrawer: Court;
  updateCourtById: (courtId: string, updater: (c: Court) => Court) => void;
  onToggleCourtDefault?: () => void;
  onClose: () => void;
  ui: UiStyles;
}

export function ScorecardCourtDrawer({
  activeTeam,
  activeCourtDrawer,
  updateCourtById,
  onToggleCourtDefault,
  onClose,
  ui
}: ScorecardCourtDrawerProps) {
  const { cardSurface, inputSurface, subtleText, borderLineClass, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);
  const { dragY, isDragging, swipeHandleProps } = useSwipeToDismiss(onClose);
  const [justSaved, setJustSaved] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const updateAndAutoSave = (updater: (c: Court) => Court) => {
    updateCourtById(activeCourtDrawer.id, updater);
    setJustSaved(true);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setJustSaved(false), 1800);
  };

  const matchup = formatCourtMatchup(activeTeam, activeCourtDrawer, 'Open');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center phone-landscape:items-center justify-center p-3 pb-[calc(0.75rem+max(1.25rem,env(safe-area-inset-bottom)))] sm:pb-3 phone-landscape:pb-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scorecard-drawer-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
        className={`w-full max-w-md phone-landscape:max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-3xl phone-landscape:rounded-2xl border shadow-2xl p-5 phone-landscape:p-4 space-y-4 phone-landscape:space-y-3 outline-none ${
          isDragging ? '' : 'transition-transform duration-200 ease-out'
        } ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div {...swipeHandleProps} className="space-y-2">
          <BottomSheetGrabBar />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 id="scorecard-drawer-title" className="text-lg font-black">{activeCourtDrawer.label}</h2>
              <p
                className={`text-sm leading-snug ${
                  activeCourtDrawer.isDefaulted ? 'font-bold text-rose-600 dark:text-rose-400' : subtleText
                }`}
              >
                {activeCourtDrawer.isDefaulted ? 'Defaulted' : matchup.fullText}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close score drawer"
              {...btnProps('secondary', 'icon')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!matchup.isHeadToHead && (
          <div className="space-y-2">
            <div className={`text-xs font-extrabold uppercase tracking-wide ${subtleText}`}>
              Opponent Player(s)
            </div>
            {activeCourtDrawer.slots.map((_, idx) => (
              <input
                key={idx}
                type="text"
                aria-label={`Opponent Player ${idx + 1} name`}
                value={(activeCourtDrawer.oppNames || [])[idx] || ''}
                placeholder={`Opponent Player ${idx + 1}`}
                onChange={(e) => {
                  const val = e.target.value;
                  updateAndAutoSave((c) => {
                    const nextOpp = c.slots.map((_, i) => (c.oppNames || [])[i] || '');
                    nextOpp[idx] = val;
                    return { ...c, oppNames: nextOpp };
                  });
                }}
                className={`w-full rounded-xl border px-3 py-2.5 text-sm font-semibold ${inputSurface}`}
              />
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 items-end">
          <label className="block min-w-0">
            <span className={`block text-xs font-extrabold uppercase leading-tight break-words ${subtleText}`}>
              {matchup.isHeadToHead ? matchup.sideAText : activeTeam.name}
            </span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={2}
              value={activeCourtDrawer.ourScore}
              onChange={(e) =>
                updateAndAutoSave((c) => ({
                  ...c,
                  ourScore: e.target.value.replace(/[^0-9]/g, '').slice(0, 2)
                }))
              }
              className={`mt-1.5 w-full rounded-xl border px-3 py-2.5 text-center text-xl font-black tabular-nums ${inputSurface}`}
            />
          </label>
          <label className="block min-w-0">
            <span className={`block text-xs font-extrabold uppercase leading-tight break-words ${subtleText}`}>
              {matchup.isHeadToHead ? matchup.sideBText : 'Opponent'}
            </span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={2}
              value={activeCourtDrawer.oppScore}
              onChange={(e) =>
                updateAndAutoSave((c) => ({
                  ...c,
                  oppScore: e.target.value.replace(/[^0-9]/g, '').slice(0, 2)
                }))
              }
              className={`mt-1.5 w-full rounded-xl border px-3 py-2.5 text-center text-xl font-black tabular-nums ${inputSurface}`}
            />
          </label>
        </div>

        {activeCourtDrawer.showTb && (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <input
              type="text"
              inputMode="numeric"
              aria-label="Our tiebreak score"
              placeholder="Our TB"
              value={activeCourtDrawer.ourTb}
              onChange={(e) =>
                updateAndAutoSave((c) => ({
                  ...c,
                  ourTb: e.target.value.replace(/[^0-9]/g, '').slice(0, 2)
                }))
              }
              className={`rounded-xl border px-3 py-2.5 text-center text-sm font-bold tabular-nums ${inputSurface}`}
            />
            <input
              type="text"
              inputMode="numeric"
              aria-label="Opponent tiebreak score"
              placeholder="Opp TB"
              value={activeCourtDrawer.oppTb}
              onChange={(e) =>
                updateAndAutoSave((c) => ({
                  ...c,
                  oppTb: e.target.value.replace(/[^0-9]/g, '').slice(0, 2)
                }))
              }
              className={`rounded-xl border px-3 py-2.5 text-center text-sm font-bold tabular-nums ${inputSurface}`}
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => updateAndAutoSave((c) => ({ ...c, showTb: !c.showTb }))}
            {...btnProps('secondary', 'md')}
          >
            {activeCourtDrawer.showTb ? 'Hide Tiebreak' : '+ Add Tiebreak'}
          </button>
          <div className="flex items-center gap-2.5">
            <span
              aria-live="polite"
              className={`text-xs font-semibold transition-opacity ${
                justSaved ? 'text-emerald-600 dark:text-emerald-400 opacity-100' : `${subtleText} opacity-75`
              }`}
            >
              {justSaved ? 'Saved' : 'Auto-saves'}
            </span>
            <button type="button" onClick={onClose} {...btnProps('primary', 'md')}>
              Done
            </button>
          </div>
        </div>

        {onToggleCourtDefault && (
          <div className={`pt-2.5 border-t ${borderLineClass}`}>
            <button
              type="button"
              onClick={onToggleCourtDefault}
              {...btnProps(
                'secondary',
                'sm',
                activeCourtDrawer.isDefaulted
                  ? 'w-full text-emerald-700 dark:text-emerald-400'
                  : 'w-full text-rose-600 dark:text-rose-400'
              )}
            >
              {activeCourtDrawer.isDefaulted ? 'Clear Default (Restore Match)' : 'Mark Match Defaulted'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

