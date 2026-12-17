import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppTheme,
  CheckInSubTab,
  HomeAway,
  MatchInfo,
  ScheduledMatch,
  Team,
  UiStyles
} from '../../types';
import { parseScheduleLines } from '../../utils/scheduleHelpers';
import { uid } from '../../utils/storage';
import { isTeamInPracticeMode } from '../../utils/teamHelpers';
import {
  formatRoundDuration,
  formatWarmupWindow,
  getPracticeRoundTimes
} from '../../utils/practicePools';
import { ArrowRight, Calendar, Check, ChevronDown, FileSpreadsheet, Lock, Plus, Trash } from '../Icons';
import { JttHelpTip } from '../JttHelpTip';
import { MatchDatePicker } from '../MatchDatePicker';
import { TimeInput } from './CheckInControls';

type DetailsFormMode =
  | { kind: 'current' }
  | { kind: 'new' }
  | { kind: 'edit'; matchId: string };

interface ScheduledMatchDraft {
  date: string;
  homeAway: HomeAway;
  opponent: string;
  location: string;
  checkInTime: string;
  doublesTime: string;
  singlesTime: string;
}

interface CheckInDetailsSectionProps {
  activeTeam: Team;
  teamCount: number;
  inCount: number;
  pendingCount: number;
  outCount: number;
  setCheckInSubTab: (tab: CheckInSubTab) => void;
  updateMatchInfo: <K extends keyof MatchInfo>(field: K, value: MatchInfo[K]) => void;
  updateMatchDate: (nextDate: string, applyAll: boolean) => void;
  isDetailsLocked: boolean;
  onToggleDetailsLock: () => void;
  onAddScheduledMatches: (matches: ScheduledMatch[]) => void;
  onUpdateScheduledMatch: (matchId: string, patch: Partial<ScheduledMatch>) => void;
  onRemoveScheduledMatch: (matchId: string) => void;
  onLoadScheduledMatch: (matchId: string) => void;
  onOpenJttGuide?: () => void;
  isWorkspaceOwner: boolean;
  showToast?: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function CheckInDetailsSection({
  activeTeam,
  teamCount,
  inCount,
  pendingCount,
  outCount,
  setCheckInSubTab,
  updateMatchInfo,
  updateMatchDate,
  isDetailsLocked,
  onToggleDetailsLock,
  onAddScheduledMatches,
  onUpdateScheduledMatch,
  onRemoveScheduledMatch,
  onLoadScheduledMatch,
  onOpenJttGuide,
  isWorkspaceOwner,
  showToast,
  isDarkMode,
  theme,
  ui
}: CheckInDetailsSectionProps) {
  const m = activeTeam.matchInfo;
  const isPractice = isTeamInPracticeMode(activeTeam);
  const practiceTimes = getPracticeRoundTimes(activeTeam);
  const schedule = isPractice ? [] : activeTeam.schedule || [];
  const { cardSurface, mutedSurface, inputSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;
  const endTimeRef = useRef<HTMLInputElement | null>(null);
  const warmupTimeRef = useRef<HTMLInputElement | null>(null);
  const doublesTimeRef = useRef<HTMLInputElement | null>(null);
  const singlesTimeRef = useRef<HTMLInputElement | null>(null);
  const detailsSectionRef = useRef<HTMLElement | null>(null);

  const [formMode, setFormMode] = useState<DetailsFormMode>({ kind: 'current' });
  const [isScheduleExpanded, setIsScheduleExpanded] = useState(false);
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [pasteDraft, setPasteDraft] = useState('');
  const [draftMatch, setDraftMatch] = useState<ScheduledMatchDraft>(() => ({
    date: '',
    homeAway: 'Home',
    opponent: '',
    location: '',
    checkInTime: m.checkInTime || '',
    doublesTime: m.doublesTime || '',
    singlesTime: m.singlesTime || ''
  }));

  useEffect(() => {
    setFormMode({ kind: 'current' });
    setIsScheduleExpanded(false);
    setIsPasteOpen(false);
    setPasteDraft('');
  }, [activeTeam.id]);

  // If the queued match being edited was deleted or loaded, fall back to This Week
  const editingMatchIdx =
    formMode.kind === 'edit' ? schedule.findIndex((item) => item.id === formMode.matchId) : -1;
  const editingMatch = editingMatchIdx >= 0 ? schedule[editingMatchIdx] : null;
  const activeFormKind: 'current' | 'new' | 'edit' =
    formMode.kind === 'edit' && !editingMatch ? 'current' : formMode.kind;

  const parsedPastePreview = useMemo(
    () =>
      parseScheduleLines(pasteDraft, {
        checkInTime: m.checkInTime,
        doublesTime: m.doublesTime,
        singlesTime: m.singlesTime
      }),
    [pasteDraft, m.checkInTime, m.doublesTime, m.singlesTime]
  );

  const openNewScheduledMatch = () => {
    if (!isWorkspaceOwner) {
      showToast?.('Head Coach only');
      return;
    }
    setDraftMatch({
      date: '',
      homeAway: 'Home',
      opponent: '',
      location: '',
      checkInTime: m.checkInTime || '',
      doublesTime: m.doublesTime || '',
      singlesTime: m.singlesTime || ''
    });
    setIsPasteOpen(false);
    setFormMode({ kind: 'new' });
    detailsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openEditScheduledMatch = (matchId: string) => {
    if (!isWorkspaceOwner) {
      showToast?.('Head Coach only');
      return;
    }
    setIsPasteOpen(false);
    setFormMode({ kind: 'edit', matchId });
    detailsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const saveDraftScheduledMatch = (addAnother: boolean) => {
    const date = draftMatch.date.trim();
    const opponent = draftMatch.opponent.trim();
    const location = draftMatch.location.trim();
    if (!date && !opponent) return;
    const checkInTime = draftMatch.checkInTime.trim();
    const doublesTime = draftMatch.doublesTime.trim();
    const singlesTime = draftMatch.singlesTime.trim();
    onAddScheduledMatches([
      {
        id: uid('sched'),
        date,
        opponent,
        location,
        homeAway: draftMatch.homeAway,
        ...(checkInTime ? { checkInTime } : {}),
        ...(doublesTime ? { doublesTime } : {}),
        ...(singlesTime ? { singlesTime } : {})
      }
    ]);
    if (addAnother) {
      setDraftMatch({
        date: '',
        homeAway: 'Home',
        opponent: '',
        location: '',
        checkInTime,
        doublesTime,
        singlesTime
      });
    } else {
      setFormMode({ kind: 'current' });
    }
  };

  const handleImportPaste = () => {
    if (parsedPastePreview.length === 0) return;
    onAddScheduledMatches(parsedPastePreview);
    setPasteDraft('');
    setIsPasteOpen(false);
  };

  const formValues =
    activeFormKind === 'new'
      ? draftMatch
      : activeFormKind === 'edit' && editingMatch
        ? {
            date: editingMatch.date,
            homeAway: editingMatch.homeAway,
            opponent: editingMatch.opponent,
            location: editingMatch.location,
            checkInTime: editingMatch.checkInTime ?? m.checkInTime ?? '',
            doublesTime: editingMatch.doublesTime ?? m.doublesTime ?? '',
            singlesTime: editingMatch.singlesTime ?? m.singlesTime ?? ''
          }
        : {
            date: m.date,
            homeAway: m.homeAway || 'Home',
            opponent: m.opponent,
            location: m.location,
            checkInTime: m.checkInTime,
            doublesTime: m.doublesTime,
            singlesTime: m.singlesTime
          };

  const formInstanceKey =
    activeFormKind === 'current'
      ? 'current'
      : activeFormKind === 'new'
        ? `new-${schedule.length}`
        : `edit-${editingMatch?.id || ''}`;

  const handleFieldDateChange = (nextDate: string, applyAll: boolean) => {
    if (activeFormKind === 'current') {
      updateMatchDate(nextDate, applyAll);
    } else if (activeFormKind === 'new') {
      setDraftMatch((prev) => ({ ...prev, date: nextDate }));
    } else if (editingMatch) {
      onUpdateScheduledMatch(editingMatch.id, { date: nextDate });
    }
  };

  const handleFieldChange = (
    field: 'homeAway' | 'opponent' | 'location' | 'checkInTime' | 'doublesTime' | 'singlesTime',
    value: string
  ) => {
    if (activeFormKind === 'current') {
      if (field === 'homeAway') {
        updateMatchInfo('homeAway', value as HomeAway);
      } else {
        updateMatchInfo(field, value);
      }
    } else if (activeFormKind === 'new') {
      setDraftMatch((prev) => ({
        ...prev,
        [field]: field === 'homeAway' ? (value as HomeAway) : value
      }));
    } else if (editingMatch) {
      onUpdateScheduledMatch(
        editingMatch.id,
        field === 'homeAway' ? { homeAway: value as HomeAway } : { [field]: value }
      );
    }
  };

  const showLockedView = activeFormKind === 'current' && isDetailsLocked;
  const showScheduleBody = isScheduleExpanded || activeFormKind !== 'current' || isPasteOpen;
  const canSaveDraft = Boolean(draftMatch.date.trim() || draftMatch.opponent.trim());

  return (
    <div
      className={`lg:flex-1 min-w-0 grid grid-cols-1 lg:grid-cols-12 lg:divide-x ${dividerClass} ${
        isDarkMode ? 'lg:bg-surface-dark-deep' : 'lg:bg-white'
      }`}
    >
      {/* LEFT COLS: UNIFIED MATCH DETAILS & SEASON SCHEDULE WORKSPACE */}
      <section
        ref={detailsSectionRef}
        className={`lg:col-span-7 xl:col-span-8 w-full rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-8 xl:p-10 space-y-5 phone-landscape:space-y-3 ${cardSurface} lg:bg-transparent`}
      >
        {/* UNIFIED HEADER OR MODE SWITCHER */}
        {activeFormKind === 'current' ? (
          <div className={`flex items-center justify-between gap-3 lg:pb-4 lg:border-b ${borderLineClass}`}>
            <div className="min-w-0">
              <h2 className="text-base md:text-lg lg:text-xl font-black tracking-tight leading-tight">
                {isPractice ? 'Matchplay Details' : 'Match Details'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onToggleDetailsLock}
              aria-pressed={isDetailsLocked}
              aria-disabled={!isWorkspaceOwner || undefined}
              title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
              aria-label={
                !isWorkspaceOwner
                  ? 'Match details managed by Head Coach'
                  : isDetailsLocked
                    ? 'Unlock to edit match details'
                    : 'Save and lock match details'
              }
              className={`min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 transition ${
                !isWorkspaceOwner
                  ? isDarkMode
                    ? 'bg-slate-800/70 border-slate-700 text-slate-300 opacity-45 cursor-not-allowed'
                    : 'bg-slate-100 border-slate-200 text-slate-600 opacity-45 cursor-not-allowed'
                  : !isDetailsLocked
                    ? 'border-transparent shadow-sm active:scale-[0.98]'
                    : isDarkMode
                      ? 'bg-slate-800/80 border-slate-700 text-slate-100 hover:bg-slate-800 active:scale-[0.98]'
                      : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200/80 active:scale-[0.98]'
              }`}
              style={
                isWorkspaceOwner && !isDetailsLocked
                  ? isDarkMode
                    ? { backgroundColor: theme.accent400, color: theme.accentText }
                    : { backgroundColor: theme.dark900, color: theme.accent400 }
                  : undefined
              }
            >
              {!isWorkspaceOwner ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Head Coach</span>
                </>
              ) : isDetailsLocked ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Done</span>
                </>
              )}
            </button>
          </div>
        ) : (
          <div className={`space-y-2.5 lg:pb-4 lg:border-b ${borderLineClass}`}>
            <div
              role="tablist"
              aria-label="Match editor scope"
              className={`grid grid-cols-2 p-1 rounded-xl border gap-1 ${
                isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={false}
                onClick={() => setFormMode({ kind: 'current' })}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition truncate ${
                  isDarkMode ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                This Week
              </button>
              <div
                role="tab"
                aria-selected={true}
                className="min-h-[36px] px-3 rounded-lg text-xs font-extrabold flex items-center justify-center shadow-sm truncate"
                style={
                  isDarkMode
                    ? { backgroundColor: theme.accent400, color: theme.accentText }
                    : { backgroundColor: theme.dark900, color: theme.accent400 }
                }
              >
                {activeFormKind === 'new'
                  ? `New Match (#${schedule.length + 1})`
                  : `Upcoming #${editingMatchIdx + 1}`}
              </div>
            </div>
            <p className={`text-xs font-semibold leading-snug ${subtleText}`}>
              {activeFormKind === 'new'
                ? 'Times pre-filled from this week · saves to upcoming queue'
                : 'Saves automatically · tap Load to make this week’s match'}
            </p>
          </div>
        )}

        {/* SINGLE UNIFIED FORM (THIS WEEK, ADD UPCOMING, OR EDIT UPCOMING) */}
        {showLockedView ? (
          isPractice ? (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <div className={`rounded-xl border px-3.5 py-3 ${mutedSurface}`}>
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Session Date
                  </span>
                  <div className="mt-0.5 text-sm font-extrabold truncate">
                    {m.date || <span className={`font-semibold ${subtleText}`}>Not set</span>}
                  </div>
                </div>
                <div className={`rounded-xl border px-3.5 py-3 ${mutedSurface}`}>
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Location
                  </span>
                  <div className="mt-0.5 text-sm font-extrabold truncate">
                    {m.location || <span className={`font-semibold ${subtleText}`}>Not set</span>}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Time', val: practiceTimes.timeWindow },
                  { label: 'Warmup', val: formatWarmupWindow(practiceTimes.warmup) }
                ].map((item) => (
                  <div key={item.label} className={`rounded-xl border px-3.5 py-3 ${mutedSurface}`}>
                    <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                      {item.label}
                    </span>
                    <div className="mt-0.5 text-sm font-extrabold tabular-nums">
                      {item.val || <span className={`font-semibold ${subtleText}`}>—</span>}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    label: 'Rounds',
                    val: `${practiceTimes.roundCount} ${practiceTimes.roundCount === 1 ? 'Round' : 'Rounds'}`
                  },
                  {
                    label: 'Each Round',
                    val: formatRoundDuration(practiceTimes.roundDurationMinutes)
                  }
                ].map((item) => (
                  <div key={item.label} className={`rounded-xl border px-3.5 py-3 ${mutedSurface}`}>
                    <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                      {item.label}
                    </span>
                    <div className="mt-0.5 text-sm font-extrabold tabular-nums">
                      {item.val || <span className={`font-semibold ${subtleText}`}>—</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <div className={`rounded-xl border px-3.5 py-3 ${mutedSurface}`}>
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Match Date
                  </span>
                  <div className="mt-0.5 text-sm font-extrabold truncate">
                    {m.date || <span className={`font-semibold ${subtleText}`}>Not set</span>}
                  </div>
                </div>
                <div className={`rounded-xl border px-3.5 py-3 ${mutedSurface}`}>
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Home / Away
                  </span>
                  <div className="mt-0.5 text-sm font-extrabold truncate">{m.homeAway || 'Home'}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className={`rounded-xl border px-3.5 py-3 ${mutedSurface}`}>
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Opponent
                  </span>
                  <div className="mt-0.5 text-sm font-extrabold truncate">
                    {m.opponent || <span className={`font-semibold ${subtleText}`}>Not set</span>}
                  </div>
                </div>
                <div className={`rounded-xl border px-3.5 py-3 ${mutedSurface}`}>
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Location
                  </span>
                  <div className="mt-0.5 text-sm font-extrabold truncate">
                    {m.location || <span className={`font-semibold ${subtleText}`}>Not set</span>}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                {[
                  { label: 'Check-In', val: m.checkInTime },
                  { label: 'Doubles', val: m.doublesTime },
                  { label: 'Singles', val: m.singlesTime }
                ].map((item) => (
                  <div key={item.label} className={`rounded-xl border px-2 sm:px-3 py-3 text-center ${mutedSurface}`}>
                    <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                      {item.label}
                    </span>
                    <div className="mt-0.5 text-[13px] sm:text-sm font-extrabold tabular-nums truncate">
                      {item.val || <span className={`font-semibold ${subtleText}`}>—</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        ) : isPractice ? (
          <div className="space-y-4 pt-1">
            <div className="grid grid-cols-2 gap-3 items-end">
              <div className="block min-w-0">
                <div className="h-4 flex items-center">
                  <span className={`text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>
                    Session Date
                  </span>
                </div>
                <MatchDatePicker
                  value={formValues.date}
                  onChange={handleFieldDateChange}
                  teamCount={1}
                  inputSurface={inputSurface}
                  cardSurface={cardSurface}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  btnProps={btnProps}
                />
              </div>
              <label className="block min-w-0">
                <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>
                  Location
                </span>
                <input
                  type="text"
                  value={formValues.location}
                  placeholder="Club / Courts"
                  onChange={(e) => handleFieldChange('location', e.target.value)}
                  className={`mt-1.5 h-[42px] w-full rounded-xl border px-3 text-base sm:text-sm font-semibold ${inputSurface}`}
                />
              </label>
            </div>

            <label className="block min-w-0">
              <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>
                Session Label (Optional)
              </span>
              <input
                type="text"
                value={formValues.opponent}
                placeholder="Club Matchplay"
                onChange={(e) => handleFieldChange('opponent', e.target.value)}
                className={`mt-1.5 h-[42px] w-full rounded-xl border px-3 text-base sm:text-sm font-semibold ${inputSurface}`}
              />
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-start">
              <TimeInput
                key={`${activeTeam.id}-${formInstanceKey}-start-${practiceTimes.start}`}
                label="Start"
                value={practiceTimes.start}
                placeholder="3:00 PM"
                enterKeyHint="next"
                nextInputRef={endTimeRef}
                onCommit={(val) => updateMatchInfo('startTime', val)}
                inputSurface={inputSurface}
                subtleText={subtleText}
              />
              <TimeInput
                key={`${activeTeam.id}-${formInstanceKey}-end-${practiceTimes.end}`}
                inputRef={endTimeRef}
                label="End"
                value={practiceTimes.end}
                placeholder="5:00 PM"
                enterKeyHint="next"
                nextInputRef={warmupTimeRef}
                onCommit={(val) => updateMatchInfo('endTime', val)}
                inputSurface={inputSurface}
                subtleText={subtleText}
              />
              <TimeInput
                key={`${activeTeam.id}-${formInstanceKey}-warmup-${practiceTimes.warmup}`}
                inputRef={warmupTimeRef}
                label="Warmup"
                value={practiceTimes.warmup}
                placeholder="3:00 - 3:15 PM"
                enterKeyHint="done"
                onCommit={(val) => handleFieldChange('checkInTime', val)}
                inputSurface={inputSurface}
                subtleText={subtleText}
              />
              <div className="block min-w-0">
                <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>
                  Rounds
                </span>
                <div
                  role="group"
                  aria-label="Number of rounds"
                  className={`mt-1.5 h-[42px] w-full rounded-xl border flex items-center justify-between overflow-hidden ${inputSurface}`}
                >
                  <button
                    type="button"
                    aria-label="Decrease rounds"
                    disabled={practiceTimes.roundCount <= 1}
                    onClick={() =>
                      updateMatchInfo('roundCount', Math.max(1, practiceTimes.roundCount - 1))
                    }
                    className={`w-10 h-full flex items-center justify-center text-base font-black transition active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed ${
                      isDarkMode ? 'hover:bg-slate-800/80 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    −
                  </button>
                  <span
                    aria-live="polite"
                    className="flex-1 text-center text-sm font-black tabular-nums select-none"
                  >
                    {practiceTimes.roundCount}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase rounds"
                    disabled={practiceTimes.roundCount >= 3}
                    onClick={() =>
                      updateMatchInfo('roundCount', Math.min(3, practiceTimes.roundCount + 1))
                    }
                    className={`w-10 h-full flex items-center justify-center text-base font-black transition active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed ${
                      isDarkMode ? 'hover:bg-slate-800/80 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-1">
            <div className="grid grid-cols-2 gap-3 items-end">
              <div className="block min-w-0">
                <div className="h-4 flex items-center">
                  <span className={`text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>
                    Match Date
                  </span>
                </div>
                <MatchDatePicker
                  value={formValues.date}
                  onChange={handleFieldDateChange}
                  teamCount={activeFormKind === 'current' ? teamCount : 1}
                  inputSurface={inputSurface}
                  cardSurface={cardSurface}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  btnProps={btnProps}
                />
              </div>
              <div className="block min-w-0">
                <div className="h-4 flex items-center gap-1.5">
                  <span className={`text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>
                    Home / Away
                  </span>
                  <JttHelpTip
                    title="Home vs. Away in JTT"
                    body="Home captains submit the official scorecard. Away hides score entry while still logging W/L/T and lineups."
                    align="right"
                    isDarkMode={isDarkMode}
                    theme={theme}
                    onOpenFullGuide={onOpenJttGuide}
                  />
                </div>
                <div
                  role="group"
                  aria-label="Home or Away"
                  className={`mt-1.5 h-[42px] grid grid-cols-2 p-1 rounded-xl border ${
                    isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-slate-100 border-slate-200'
                  }`}
                >
                  {(['Home', 'Away'] as const).map((opt) => {
                    const active = (formValues.homeAway || 'Home') === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleFieldChange('homeAway', opt)}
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
            </div>
            <div className="grid grid-cols-2 gap-3 items-start">
              <label className="block min-w-0">
                <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>
                  Opponent
                </span>
                <input
                  type="text"
                  value={formValues.opponent}
                  placeholder="Opponent Team"
                  onChange={(e) => handleFieldChange('opponent', e.target.value)}
                  className={`mt-1.5 h-[42px] w-full rounded-xl border px-3 text-base sm:text-sm font-semibold ${inputSurface}`}
                />
              </label>
              <label className="block min-w-0">
                <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>
                  Location
                </span>
                <input
                  type="text"
                  value={formValues.location}
                  placeholder="Club / Courts"
                  onChange={(e) => handleFieldChange('location', e.target.value)}
                  className={`mt-1.5 h-[42px] w-full rounded-xl border px-3 text-base sm:text-sm font-semibold ${inputSurface}`}
                />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-3 items-start">
              <TimeInput
                key={`${activeTeam.id}-${formInstanceKey}-checkInTime`}
                label="Check-In"
                value={formValues.checkInTime}
                placeholder="3:45 PM"
                enterKeyHint="next"
                nextInputRef={doublesTimeRef}
                onCommit={(val) => handleFieldChange('checkInTime', val)}
                inputSurface={inputSurface}
                subtleText={subtleText}
              />
              <TimeInput
                key={`${activeTeam.id}-${formInstanceKey}-doublesTime`}
                inputRef={doublesTimeRef}
                label="Doubles"
                value={formValues.doublesTime}
                placeholder="4:00 PM"
                enterKeyHint="next"
                nextInputRef={singlesTimeRef}
                onCommit={(val) => handleFieldChange('doublesTime', val)}
                inputSurface={inputSurface}
                subtleText={subtleText}
              />
              <TimeInput
                key={`${activeTeam.id}-${formInstanceKey}-singlesTime`}
                inputRef={singlesTimeRef}
                label="Singles"
                value={formValues.singlesTime}
                placeholder="5:00 PM"
                enterKeyHint="done"
                onCommit={(val) => handleFieldChange('singlesTime', val)}
                inputSurface={inputSurface}
                subtleText={subtleText}
              />
            </div>

            {activeFormKind === 'new' && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={!canSaveDraft}
                  onClick={() => saveDraftScheduledMatch(true)}
                  className={`h-11 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] disabled:opacity-45 ${
                    isDarkMode
                      ? 'bg-slate-800/80 border-slate-700 text-slate-100 hover:bg-slate-800'
                      : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200/80'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save &amp; Add</span>
                </button>
                <button
                  type="button"
                  disabled={!canSaveDraft}
                  onClick={() => saveDraftScheduledMatch(false)}
                  className="h-11 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm transition active:scale-[0.98] disabled:opacity-45"
                  style={
                    isDarkMode
                      ? { backgroundColor: theme.accent400, color: theme.accentText }
                      : { backgroundColor: theme.dark900, color: theme.accent400 }
                  }
                >
                  <span>Save Match</span>
                </button>
              </div>
            )}

            {activeFormKind === 'edit' && editingMatch && (
              <div className="flex items-center justify-between gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onRemoveScheduledMatch(editingMatch.id);
                    setFormMode({ kind: 'current' });
                  }}
                  className={`h-10 px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
                    isDarkMode
                      ? 'text-rose-300 hover:bg-rose-500/15'
                      : 'text-rose-600 hover:bg-rose-50'
                  }`}
                >
                  <Trash className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLoadScheduledMatch(editingMatch.id);
                    setFormMode({ kind: 'current' });
                  }}
                  className="h-10 px-4 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center shadow-sm transition active:scale-[0.98]"
                  style={
                    isDarkMode
                      ? { backgroundColor: theme.accent400, color: theme.accentText }
                      : { backgroundColor: theme.dark900, color: theme.accent400 }
                  }
                >
                  Load as This Week
                </button>
              </div>
            )}
          </div>
        )}

        {/* COLLAPSIBLE UPCOMING SCHEDULE SECTION */}
        {!isPractice && (
        <div className={`pt-3 border-t space-y-3 ${borderLineClass}`}>
          <button
            type="button"
            onClick={() => {
              if (activeFormKind !== 'current') {
                setFormMode({ kind: 'current' });
                setIsScheduleExpanded(false);
              } else {
                setIsScheduleExpanded((v) => !v);
              }
            }}
            aria-expanded={showScheduleBody}
            className={`w-full min-h-[44px] -mx-2 px-2 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left transition ${
              isDarkMode ? 'hover:bg-slate-800/60' : 'hover:bg-slate-100/80'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Calendar className={`w-4 h-4 shrink-0 ${subtleText}`} />
              <span className="text-xs font-extrabold uppercase tracking-[0.08em] truncate">
                Upcoming Schedule
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                {schedule.length > 0 ? `${schedule.length} queued` : 'Add future matches'}
              </span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${subtleText} ${
                  showScheduleBody ? 'rotate-180' : ''
                }`}
              />
            </div>
          </button>

          {showScheduleBody && (
            <>
              {schedule.length > 0 && (
            <div
              className={`rounded-xl border divide-y overflow-hidden ${mutedSurface} ${
                isDarkMode ? 'divide-slate-800' : 'divide-slate-200/80'
              }`}
            >
              {schedule.map((item, idx) => {
                const isSelected = activeFormKind === 'edit' && editingMatch?.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={`px-3 py-2.5 flex items-center justify-between gap-2.5 transition ${
                      isSelected
                        ? isDarkMode
                          ? 'bg-slate-800/80'
                          : 'bg-slate-200/65'
                        : ''
                    }`}
                  >
                    {isWorkspaceOwner ? (
                      <button
                        type="button"
                        onClick={() =>
                          isSelected ? setFormMode({ kind: 'current' }) : openEditScheduledMatch(item.id)
                        }
                        className="min-w-0 flex-1 text-left py-0.5 rounded-lg"
                        aria-label={`Edit scheduled match ${item.opponent || item.date}`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold truncate tabular-nums">
                          <span
                            className="shrink-0"
                            style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="truncate">{item.date || 'Date TBD'}</span>
                          <span className={`font-semibold shrink-0 ${subtleText}`}>· {item.homeAway}</span>
                          {isSelected && (
                            <span
                              className="text-[10px] font-black uppercase tracking-wider shrink-0"
                              style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                            >
                              · Editing
                            </span>
                          )}
                        </div>
                        <div className={`text-xs font-semibold truncate mt-0.5 ${subtleText}`}>
                          {[item.opponent ? `vs ${item.opponent}` : 'Opponent TBD', item.location]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </button>
                    ) : (
                      <div className="min-w-0 flex-1 text-left py-0.5">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold truncate tabular-nums">
                          <span
                            className="shrink-0"
                            style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="truncate">{item.date || 'Date TBD'}</span>
                          <span className={`font-semibold shrink-0 ${subtleText}`}>· {item.homeAway}</span>
                        </div>
                        <div className={`text-xs font-semibold truncate mt-0.5 ${subtleText}`}>
                          {[item.opponent ? `vs ${item.opponent}` : 'Opponent TBD', item.location]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-disabled={!isWorkspaceOwner || undefined}
                        title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
                        onClick={() => {
                          onLoadScheduledMatch(item.id);
                          if (isSelected) setFormMode({ kind: 'current' });
                        }}
                        className={`h-8 px-2.5 rounded-lg text-xs font-extrabold border transition whitespace-nowrap ${
                          !isWorkspaceOwner
                            ? isDarkMode
                              ? 'bg-slate-800 border-slate-700 text-slate-300 opacity-45 cursor-not-allowed'
                              : 'bg-white border-slate-200 text-slate-600 opacity-45 cursor-not-allowed'
                            : idx === 0 && !isSelected
                              ? 'border-transparent shadow-sm active:scale-[0.97]'
                              : isDarkMode
                                ? 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700 active:scale-[0.97]'
                                : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100 active:scale-[0.97]'
                        }`}
                        style={
                          isWorkspaceOwner && idx === 0 && !isSelected
                            ? isDarkMode
                              ? { backgroundColor: theme.accent400, color: theme.accentText }
                              : { backgroundColor: theme.dark900, color: theme.accent400 }
                            : undefined
                        }
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        aria-disabled={!isWorkspaceOwner || undefined}
                        title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
                        onClick={() => {
                          onRemoveScheduledMatch(item.id);
                          if (isSelected) setFormMode({ kind: 'current' });
                        }}
                        aria-label={`Remove scheduled match ${item.opponent || item.date}`}
                        className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition ${
                          !isWorkspaceOwner
                            ? 'text-slate-400 opacity-45 cursor-not-allowed'
                            : isDarkMode
                              ? 'text-slate-400 hover:text-rose-400 hover:bg-slate-800'
                              : 'text-slate-400 hover:text-rose-600 hover:bg-slate-200/70'
                        }`}
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* BALANCED 2-COLUMN ACTION BAR ALIGNED WITH FORM INPUTS */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              aria-disabled={!isWorkspaceOwner || undefined}
              title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
              onClick={() => {
                if (activeFormKind === 'new') {
                  setFormMode({ kind: 'current' });
                } else {
                  openNewScheduledMatch();
                }
              }}
              className={`h-11 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition ${
                !isWorkspaceOwner
                  ? isDarkMode
                    ? 'bg-slate-950/70 border-slate-800 text-slate-300 opacity-45 cursor-not-allowed'
                    : 'bg-slate-50 border-slate-200 text-slate-600 opacity-45 cursor-not-allowed'
                  : activeFormKind === 'new'
                    ? 'border-transparent shadow-sm active:scale-[0.98]'
                    : isDarkMode
                      ? 'bg-slate-950/70 border-slate-800 text-slate-100 hover:border-slate-700 hover:bg-slate-900 active:scale-[0.98]'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100 active:scale-[0.98]'
              }`}
              style={
                isWorkspaceOwner && activeFormKind === 'new'
                  ? isDarkMode
                    ? { backgroundColor: theme.accent400, color: theme.accentText }
                    : { backgroundColor: theme.dark900, color: theme.accent400 }
                  : undefined
              }
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Add Match</span>
            </button>
            <button
              type="button"
              aria-disabled={!isWorkspaceOwner || undefined}
              title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
              onClick={() => {
                if (!isWorkspaceOwner) {
                  showToast?.('Head Coach only');
                  return;
                }
                setIsPasteOpen((v) => !v);
                if (activeFormKind === 'new') setFormMode({ kind: 'current' });
              }}
              aria-expanded={isPasteOpen}
              className={`h-11 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition ${
                !isWorkspaceOwner
                  ? isDarkMode
                    ? 'bg-slate-950/70 border-slate-800 text-slate-300 opacity-45 cursor-not-allowed'
                    : 'bg-slate-50 border-slate-200 text-slate-600 opacity-45 cursor-not-allowed'
                  : isPasteOpen
                    ? 'border-transparent shadow-sm active:scale-[0.98]'
                    : isDarkMode
                      ? 'bg-slate-950/70 border-slate-800 text-slate-100 hover:border-slate-700 hover:bg-slate-900 active:scale-[0.98]'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100 active:scale-[0.98]'
              }`}
              style={
                isWorkspaceOwner && isPasteOpen
                  ? isDarkMode
                    ? { backgroundColor: theme.accent400, color: theme.accentText }
                    : { backgroundColor: theme.dark900, color: theme.accent400 }
                  : undefined
              }
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Paste List</span>
            </button>
          </div>

          {isPasteOpen && (
            <div className={`rounded-xl border p-3 space-y-2.5 ${mutedSurface}`}>
              <textarea
                rows={4}
                value={pasteDraft}
                onChange={(e) => setPasteDraft(e.target.value)}
                placeholder={'One match per line (comma, tab, or |):\nSun, Dec 20 | Oakridge | Metro Park | Home\nSun, Dec 27 | @ Summit South | Westside'}
                aria-label="Paste season schedule lines"
                className={`w-full rounded-xl border px-3 py-2.5 text-xs font-medium leading-relaxed resize-y ${inputSurface}`}
              />
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-semibold tabular-nums ${subtleText}`}>
                  {parsedPastePreview.length > 0
                    ? `${parsedPastePreview.length} ${parsedPastePreview.length === 1 ? 'match' : 'matches'} ready`
                    : 'Use "@ Opponent" to mark Away'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPasteOpen(false);
                      setPasteDraft('');
                    }}
                    className={`h-9 px-3 rounded-xl border text-xs font-extrabold transition ${
                      isDarkMode
                        ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={parsedPastePreview.length === 0}
                    onClick={handleImportPaste}
                    className="h-9 px-3.5 rounded-xl text-xs font-extrabold shadow-sm transition disabled:opacity-45"
                    style={
                      isDarkMode
                        ? { backgroundColor: theme.accent400, color: theme.accentText }
                        : { backgroundColor: theme.dark900, color: theme.accent400 }
                    }
                  >
                    Import {parsedPastePreview.length > 0 ? parsedPastePreview.length : ''}
                  </button>
                </div>
              </div>
            </div>
          )}
            </>
          )}
        </div>
        )}
      </section>

      {/* RIGHT COLS: DESKTOP MATCHDAY BRIEF TOWER */}
      <aside
        className={`hidden lg:flex lg:col-span-5 xl:col-span-4 flex-col min-w-0 ${
          isDarkMode ? 'bg-surface-dark text-white' : 'bg-surface-muted-light text-slate-900'
        }`}
      >
        <div
          className={`px-6 py-4 border-b flex items-center justify-between gap-2 shrink-0 ${
            isDarkMode ? 'border-white/10' : 'border-slate-200'
          }`}
        >
          <span
            className={`text-xs font-extrabold uppercase tracking-[0.14em] ${
              isDarkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {isPractice ? 'Practice Brief' : 'Matchday Brief'}
          </span>
          <span
            className={`text-xs font-black uppercase tracking-wider ${
              isPractice ? (isDarkMode ? 'text-teal-300' : 'text-teal-700') : ''
            }`}
            style={isPractice ? undefined : { color: isDarkMode ? theme.accent400 : theme.dark900 }}
          >
            {isPractice ? 'Practice' : m.homeAway || 'Home'}
          </span>
        </div>

        <div className="flex-1 px-6 py-7 flex flex-col justify-between gap-6">
          <div className="space-y-2">
            <div
              className={`text-xs font-bold uppercase tracking-wider tabular-nums ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {m.date || 'Date TBD'}
            </div>
            <div className="text-2xl font-black tracking-tight leading-tight break-words">
              {activeTeam.name}
            </div>
            <div
              className={`text-sm font-bold break-words ${
                isDarkMode ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              vs {m.opponent.trim() || 'Opponent TBD'}
            </div>
            <div
              className={`text-xs font-semibold pt-1 break-words ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {m.location.trim() || 'Club / Courts TBD'}
            </div>
          </div>

          <div
            className={`border-t pt-5 space-y-3 ${
              isDarkMode ? 'border-white/10' : 'border-slate-200'
            }`}
          >
            <div
              className={`text-[11px] font-extrabold uppercase tracking-[0.14em] ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Matchday Clock
            </div>
            <div
              className={`divide-y border-y ${
                isDarkMode ? 'divide-white/10 border-white/10' : 'divide-slate-200 border-slate-200'
              }`}
            >
              {[
                { lbl: 'Player Check-In', val: m.checkInTime || 'TBD' },
                { lbl: '1st Hour · Doubles', val: m.doublesTime || 'TBD' },
                { lbl: '2nd Hour · Singles', val: m.singlesTime || 'TBD' }
              ].map((slot) => (
                <div key={slot.lbl} className="py-2.5 flex items-center justify-between gap-3 text-xs tabular-nums">
                  <span className={`font-semibold ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                    {slot.lbl}
                  </span>
                  <span className={`font-black ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                    {slot.val}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {schedule.length > 0 && (
            <div
              className={`border-t pt-4 space-y-1.5 ${
                isDarkMode ? 'border-white/10' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[11px] font-extrabold uppercase tracking-[0.14em] ${
                    isDarkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  Up Next ({schedule.length})
                </span>
                <button
                  type="button"
                  aria-disabled={!isWorkspaceOwner || undefined}
                  title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
                  onClick={() => {
                    onLoadScheduledMatch(schedule[0].id);
                    setFormMode({ kind: 'current' });
                  }}
                  className={`text-[11px] font-extrabold underline underline-offset-2 ${
                    !isWorkspaceOwner ? 'opacity-45 cursor-not-allowed' : ''
                  }`}
                  style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                >
                  Load Next
                </button>
              </div>
              <div className="text-xs font-extrabold truncate">
                {schedule[0].opponent ? `vs ${schedule[0].opponent}` : 'Opponent TBD'}
              </div>
              <div className={`text-[11px] font-medium truncate tabular-nums ${subtleText}`}>
                {[schedule[0].date || 'Date TBD', schedule[0].homeAway, schedule[0].location]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold tabular-nums">
              <span
                className={`uppercase tracking-wider ${
                  isDarkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Roll Call
              </span>
              <span>
                <span className={isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}>{inCount} IN</span>
                <span className={`mx-1.5 ${isDarkMode ? 'text-white/25' : 'text-slate-300'}`}>·</span>
                <span className={isDarkMode ? 'text-amber-300' : 'text-amber-700'}>{pendingCount} ?</span>
                <span className={`mx-1.5 ${isDarkMode ? 'text-white/25' : 'text-slate-300'}`}>·</span>
                <span className={isDarkMode ? 'text-rose-400' : 'text-rose-600'}>{outCount} OUT</span>
              </span>
            </div>
            {activeTeam.players.length > 0 && (
              <div
                className={`h-2 rounded-full overflow-hidden flex ${
                  isDarkMode ? 'bg-white/10' : 'bg-slate-200'
                }`}
              >
                <div
                  className={isDarkMode ? 'bg-emerald-400 transition-all duration-200' : 'bg-emerald-600 transition-all duration-200'}
                  style={{ width: `${(inCount / activeTeam.players.length) * 100}%` }}
                />
                <div
                  className="bg-amber-400 transition-all duration-200"
                  style={{ width: `${(pendingCount / activeTeam.players.length) * 100}%` }}
                />
                <div
                  className={isDarkMode ? 'bg-rose-400 transition-all duration-200' : 'bg-rose-500 transition-all duration-200'}
                  style={{ width: `${(outCount / activeTeam.players.length) * 100}%` }}
                />
              </div>
            )}
          </div>
        </div>

        <div
          className={`px-6 py-4 border-t flex items-center justify-between gap-2 shrink-0 ${
            isDarkMode ? 'border-white/10' : 'border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={() => setCheckInSubTab('messages')}
            {...btnProps('secondary', 'sm')}
          >
            Messages
          </button>
          <button
            type="button"
            onClick={() => setCheckInSubTab('players')}
            {...btnProps('primary', 'sm')}
          >
            <span>Roll Call</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </aside>
    </div>
  );
}
