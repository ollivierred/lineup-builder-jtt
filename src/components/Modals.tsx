import { useEffect, useRef, useState } from 'react';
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
import { useDialogFocus } from '../utils/uiHelpers';
import { ArrowLeftRight, Check, MessageSquare, X } from './Icons';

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
      return 'Practice Mode — clears courts & roll call without logging to JTT history.';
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
            ? 'Clear Practice'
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
        className={`w-full max-w-md phone-landscape:max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-3xl phone-landscape:rounded-2xl border shadow-2xl p-5 phone-landscape:p-4 space-y-4 phone-landscape:space-y-3 outline-none ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 id="reset-modal-title" className="text-lg font-black tracking-tight">
              {allSelectedPractice ? 'Reset Practice' : 'Reset'}
            </h2>
            <p className={`text-xs sm:text-sm mt-0.5 leading-snug ${subtleText}`}>
              {allSelectedPractice
                ? 'Clear courts, practice scores & roll call for your next session.'
                : 'Log results, reset courts & roll call, and prep next week.'}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" {...btnProps('secondary', 'icon')}>
            <X className="w-4 h-4" />
          </button>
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
            {allSelectedPractice ? 'Resets for the next practice:' : 'Resets for the new week:'}
          </div>
          <p className={`leading-relaxed ${subtleText}`}>
            {allSelectedPractice
              ? 'Keeps all club players, sets Pending, closes RSVP links, resets 2D + 2S courts, and clears scores & session details.'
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
  const { cardSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);
  const isPractice = isTeamInPracticeMode(activeTeam);
  const inPlayers = activeTeam.players.filter((p) => p.status === 'in');
  const waveTime = (
    activeSlotCourt.timeSlot === '1st Hr'
      ? activeTeam.matchInfo.doublesTime
      : activeTeam.matchInfo.singlesTime
  ).trim();
  const waveLabel = waveTime || (activeSlotCourt.timeSlot === '1st Hr' ? '1st Hr' : '2nd Hr');
  const slotSplit = splitCourtSides(activeSlotCourt, activeTeam);
  const slotSideLabel = slotSplit.isHeadToHead
    ? activeSlotPicker.slotIdx < slotSplit.sideSize
      ? ' · Side A'
      : ' · Side B'
    : '';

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
        className={`w-full max-w-md phone-landscape:max-w-lg rounded-3xl phone-landscape:rounded-2xl border shadow-2xl p-4 space-y-3 max-h-[min(82vh,calc(100dvh-1.5rem))] flex flex-col outline-none ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="slot-picker-title" className="text-base font-black">
              Assign {activeSlotCourt.label}
              {slotSideLabel}
            </h2>
            <p className={`text-xs mt-0.5 ${subtleText}`}>{waveLabel} · Available (IN) Players</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close picker" {...btnProps('secondary', 'icon')}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`overflow-y-auto divide-y flex-1 ${dividerClass}`}>
          {(activeSlotCourt.slots[activeSlotPicker.slotIdx] || onStartSwap) && (
            <div
              className={`pb-2.5 grid gap-2 ${
                activeSlotCourt.slots[activeSlotPicker.slotIdx] && onStartSwap
                  ? 'grid-cols-2'
                  : 'grid-cols-1'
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
              {activeSlotCourt.slots[activeSlotPicker.slotIdx] && (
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
          {inPlayers.length === 0 ? (
            <p className={`py-6 text-center text-sm ${subtleText}`}>No players marked IN on Check-In.</p>
          ) : (
            inPlayers.map((p) => {
              const currentPid = activeSlotCourt.slots[activeSlotPicker.slotIdx];
              const busy =
                p.id !== currentPid &&
                activeTeam.courts.some(
                  (c) => c.timeSlot === activeSlotCourt.timeSlot && c.slots.includes(p.id)
                );
              const st = playerStats[p.id] || { totalPlayed: 0, timesOut: 0 };
              const wrongWave =
                (p.availabilityWindow === '1st Hr' && activeSlotCourt.timeSlot !== '1st Hr') ||
                (p.availabilityWindow === '2nd Hr' && activeSlotCourt.timeSlot !== '2nd Hr');
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => assignPlayerToSlot(activeSlotCourt.id, activeSlotPicker.slotIdx, p.id)}
                  className={`w-full py-3 px-2 flex items-center justify-between gap-2 text-left hover:bg-slate-500/10 rounded-xl ${
                    wrongWave ? 'opacity-65' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[15px] font-bold leading-snug break-words">{p.name}</span>
                      {p.gender && (
                        <span className={`text-xs font-bold shrink-0 ${subtleText}`}>
                          {p.gender}
                        </span>
                      )}
                    </div>
                    {(p.squadTag ||
                      (p.availabilityWindow && p.availabilityWindow !== 'full')) && (
                      <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                        {p.squadTag && (
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tracking-tight truncate max-w-full ${
                              isDarkMode
                                ? 'bg-slate-700/60 text-slate-300'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {p.squadTag}
                          </span>
                        )}
                        {p.availabilityWindow && p.availabilityWindow !== 'full' && (
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                              wrongWave
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            {p.availabilityWindow} only
                          </span>
                        )}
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
                  {p.id === currentPid ? (
                    <span
                      className="px-2.5 py-0.5 rounded-full text-xs font-black shrink-0"
                      style={{ backgroundColor: theme.accent400, color: theme.accentText }}
                    >
                      Current
                    </span>
                  ) : wrongWave ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-bold shrink-0">
                      Only {p.availabilityWindow}
                    </span>
                  ) : busy ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-300 text-xs font-bold shrink-0">
                      In {waveLabel}
                    </span>
                  ) : null}
                </button>
              );
            })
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
        className={`w-full max-w-md phone-landscape:max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-3xl phone-landscape:rounded-2xl border shadow-2xl p-5 phone-landscape:p-4 space-y-4 phone-landscape:space-y-3 outline-none ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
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

