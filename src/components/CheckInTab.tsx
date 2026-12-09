import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';
import type {
  AppTheme,
  CheckInSubTab,
  CheckInTextMode,
  HomeAway,
  MatchInfo,
  PlayerStatus,
  RsvpPoll,
  ScheduledMatch,
  SettingsTab,
  Team,
  TemplateKey,
  UiStyles
} from '../types';
import { parseScheduleLines } from '../utils/scheduleHelpers';
import { uid } from '../utils/storage';
import {
  buildPersonalizedCheckInMessage,
  formatTimeInput,
  getPlayerPhones,
  groupPlayersByHousehold,
  hasPlayerNameTag
} from '../utils/teamHelpers';
import { ArrowRight, Calendar, Copy, Eye, FileSpreadsheet, LinkIcon, Lock, MessageSquare, MoreHorizontal, Phone, Plus, RefreshCw, Trash, Unlock, X } from './Icons';
import { JttHelpTip } from './JttHelpTip';
import { MatchDatePicker } from './MatchDatePicker';
import { HighlightedMessagePreview, MessageLockNotice, PlayerTextRows } from './MessageTools';

interface TimeInputProps {
  inputRef?: RefObject<HTMLInputElement | null>;
  label: string;
  value: string;
  placeholder: string;
  enterKeyHint: 'next' | 'done';
  nextInputRef?: RefObject<HTMLInputElement | null>;
  onCommit: (formatted: string) => void;
  inputSurface: string;
  subtleText: string;
}

function TimeInput({
  inputRef,
  label,
  value,
  placeholder,
  enterKeyHint,
  nextInputRef,
  onCommit,
  inputSurface,
  subtleText
}: TimeInputProps) {
  const [draft, setDraft] = useState(value);
  const isFocusedRef = useRef(false);
  const draftRef = useRef(draft);
  const valueRef = useRef(value);
  const onCommitRef = useRef(onCommit);
  draftRef.current = draft;
  valueRef.current = value;
  onCommitRef.current = onCommit;

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(value);
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (isFocusedRef.current) {
        const formatted = formatTimeInput(draftRef.current);
        if (formatted !== valueRef.current) {
          onCommitRef.current(formatted);
        }
      }
    };
  }, []);

  const commitDraft = () => {
    const formatted = formatTimeInput(draftRef.current);
    draftRef.current = formatted;
    setDraft(formatted);
    if (formatted !== valueRef.current) {
      valueRef.current = formatted;
      onCommitRef.current(formatted);
    }
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    isFocusedRef.current = false;
    commitDraft();
    if (nextInputRef?.current) {
      nextInputRef.current.focus();
    } else {
      e.currentTarget.blur();
    }
  };

  return (
    <label className="block min-w-0">
      <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>{label}</span>
      <input
        ref={inputRef}
        type="text"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint={enterKeyHint}
        value={draft}
        placeholder={placeholder}
        onFocus={() => {
          isFocusedRef.current = true;
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          isFocusedRef.current = false;
          commitDraft();
        }}
        onKeyDown={handleKeyDown}
        className={`mt-1.5 h-[42px] w-full rounded-xl border px-2 sm:px-2.5 text-base sm:text-sm font-semibold ${inputSurface}`}
      />
    </label>
  );
}

interface AvailabilitySlideToggleProps {
  value: PlayerStatus | null;
  onChange: (status: PlayerStatus) => void;
  ariaLabel: string;
  targetName?: string;
  segmentedTrack: string;
  subtleText: string;
}

function AvailabilitySlideToggle({
  value,
  onChange,
  ariaLabel,
  targetName = 'all players',
  segmentedTrack,
  subtleText
}: AvailabilitySlideToggleProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`relative grid grid-cols-3 w-[132px] p-0.5 rounded-full shrink-0 ${segmentedTrack}`}
    >
      <div className="pointer-events-none absolute inset-0.5" aria-hidden="true">
        <div
          className={`h-full w-1/3 rounded-full shadow-sm transition-all duration-200 ease-out ${
            value === 'in'
              ? 'translate-x-0 bg-emerald-500 opacity-100'
              : value === 'pending'
                ? 'translate-x-full bg-amber-400 opacity-100'
                : value === 'out'
                  ? 'translate-x-[200%] bg-rose-500 opacity-100'
                  : 'translate-x-0 opacity-0'
          }`}
        />
      </div>
      <button
        type="button"
        aria-label={`Mark ${targetName} IN`}
        aria-pressed={value === 'in'}
        onClick={() => onChange('in')}
        className={`relative z-10 min-h-[40px] sm:min-h-[34px] py-1 rounded-full text-xs font-extrabold transition-colors duration-150 ${
          value === 'in' ? 'text-white' : subtleText
        }`}
      >
        IN
      </button>
      <button
        type="button"
        aria-label={`Mark ${targetName} pending`}
        aria-pressed={value === 'pending'}
        onClick={() => onChange('pending')}
        className={`relative z-10 min-h-[40px] sm:min-h-[34px] py-1 rounded-full text-xs font-extrabold transition-colors duration-150 ${
          value === 'pending' ? 'text-slate-900' : subtleText
        }`}
      >
        ?
      </button>
      <button
        type="button"
        aria-label={`Mark ${targetName} OUT`}
        aria-pressed={value === 'out'}
        onClick={() => onChange('out')}
        className={`relative z-10 min-h-[40px] sm:min-h-[34px] py-1 rounded-full text-xs font-extrabold transition-colors duration-150 ${
          value === 'out' ? 'text-white' : subtleText
        }`}
      >
        OUT
      </button>
    </div>
  );
}

interface CheckInTabProps {
  activeTeam: Team;
  teamCount: number;
  checkInSubTab: CheckInSubTab;
  setCheckInSubTab: (tab: CheckInSubTab) => void;
  checkInTextMode: CheckInTextMode;
  setCheckInTextMode: (mode: CheckInTextMode) => void;
  inCount: number;
  pendingCount: number;
  outCount: number;
  activeCheckInMessage: string;
  activeCheckInTemplate: string;
  updateMatchInfo: <K extends keyof MatchInfo>(field: K, value: MatchInfo[K]) => void;
  updateMatchDate: (nextDate: string, applyAll: boolean) => void;
  isDetailsLocked: boolean;
  onToggleDetailsLock: () => void;
  setPlayerStatus: (playerId: string, status: PlayerStatus) => void;
  onClearPlayerWindow: (playerId: string) => void;
  onClearPlayerNote: (playerId: string) => void;
  markAllStatus: (status: PlayerStatus) => void;
  copyPlainText: (text: string, label?: string) => void;
  setSettingsTemplateTab: (tab: TemplateKey) => void;
  openSettingsModal: (tab?: SettingsTab) => void;
  isCloudSignedIn: boolean;
  activeRsvpPoll: RsvpPoll | null;
  rsvpResponseCount: number;
  isRsvpBusy: boolean;
  onCreateRsvpLink: () => void;
  onToggleRsvpOpen: () => void;
  onCopyRsvpLink: () => void;
  onPreviewRsvp: () => void;
  getPlayerRsvpUrl: (playerIdOrIds?: string | string[]) => string;
  onAddScheduledMatches: (matches: ScheduledMatch[]) => void;
  onUpdateScheduledMatch: (matchId: string, patch: Partial<ScheduledMatch>) => void;
  onRemoveScheduledMatch: (matchId: string) => void;
  onLoadScheduledMatch: (matchId: string) => void;
  onOpenJttGuide?: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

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

export function CheckInTab({
  activeTeam,
  teamCount,
  checkInSubTab,
  setCheckInSubTab,
  checkInTextMode,
  setCheckInTextMode,
  inCount,
  pendingCount,
  outCount,
  activeCheckInMessage,
  activeCheckInTemplate,
  updateMatchInfo,
  updateMatchDate,
  isDetailsLocked,
  onToggleDetailsLock,
  setPlayerStatus,
  onClearPlayerWindow,
  onClearPlayerNote,
  markAllStatus,
  copyPlainText,
  setSettingsTemplateTab,
  openSettingsModal,
  isCloudSignedIn,
  activeRsvpPoll,
  rsvpResponseCount,
  isRsvpBusy,
  onCreateRsvpLink,
  onToggleRsvpOpen,
  onCopyRsvpLink,
  onPreviewRsvp,
  getPlayerRsvpUrl,
  onAddScheduledMatches,
  onUpdateScheduledMatch,
  onRemoveScheduledMatch,
  onLoadScheduledMatch,
  onOpenJttGuide,
  isDarkMode,
  theme,
  ui
}: CheckInTabProps) {
  const m = activeTeam.matchInfo;
  const schedule = activeTeam.schedule || [];
  const { cardSurface, mutedSurface, inputSurface, subtleText, dividerClass, borderLineClass, segmentedTrack, segmentedTabProps, btnProps } = ui;
  const doublesTimeRef = useRef<HTMLInputElement | null>(null);
  const singlesTimeRef = useRef<HTMLInputElement | null>(null);
  const detailsSectionRef = useRef<HTMLElement | null>(null);
  const rsvpMenuRef = useRef<HTMLDivElement | null>(null);
  const [textedKeys, setTextedKeys] = useState<Set<string>>(() => new Set());
  const [formMode, setFormMode] = useState<DetailsFormMode>({ kind: 'current' });
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [isRsvpMenuOpen, setIsRsvpMenuOpen] = useState(false);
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
    setTextedKeys(new Set());
    setFormMode({ kind: 'current' });
    setIsPasteOpen(false);
    setIsRsvpMenuOpen(false);
    setPasteDraft('');
  }, [activeTeam.id]);

  useEffect(() => {
    if (!isRsvpMenuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (rsvpMenuRef.current && !rsvpMenuRef.current.contains(e.target as Node)) {
        setIsRsvpMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsRsvpMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isRsvpMenuOpen]);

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

  const markHouseholdTexted = (entryKey: string) => {
    const ids = entryKey.split(',').filter(Boolean);
    setTextedKeys((prev) => {
      let changed = false;
      const next = new Set(prev);
      ids.forEach((pid) => {
        const key = `${checkInTextMode}:${pid}`;
        if (!next.has(key)) {
          next.add(key);
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  };

  const subTabs: Array<[CheckInSubTab, string]> = [
    ['details', 'Details'],
    ['messages', 'Messages'],
    ['players', 'Players']
  ];

  const inPlayers = activeTeam.players.filter((p) => p.status === 'in');
  const pendingPlayers = activeTeam.players.filter((p) => p.status === 'pending');
  const outPlayers = activeTeam.players.filter((p) => p.status === 'out');

  return (
    <div className="lg:flex-1 flex flex-col gap-3.5 md:gap-4 phone-landscape:gap-2.5 lg:gap-0 min-h-0">
      {/* MOBILE & TABLET PORTRAIT SUB-TAB BAR (< lg) */}
      <div
        role="tablist"
        aria-label="Check-in sections"
        className={`lg:hidden shrink-0 w-full grid grid-cols-3 p-1 phone-landscape:p-0.5 rounded-2xl phone-landscape:rounded-xl border shadow-sm gap-1 ${cardSurface}`}
      >
        {subTabs.map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={checkInSubTab === id}
            onClick={() => setCheckInSubTab(id)}
            className="min-h-[44px] phone-landscape:min-h-[34px] py-2 phone-landscape:py-1 px-1.5 rounded-xl phone-landscape:rounded-lg text-sm phone-landscape:text-xs transition truncate font-bold"
            style={
              checkInSubTab === id
                ? isDarkMode
                  ? { backgroundColor: theme.accent400, color: theme.accentText }
                  : { backgroundColor: theme.dark900, color: theme.accent400 }
                : { color: isDarkMode ? '#94A3B8' : '#475569' }
            }
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* DESKTOP TOP UNDERLINE SUB-NAV BAR (lg+) */}
      <div
        className={`hidden lg:flex shrink-0 items-center justify-between gap-4 px-6 xl:px-8 border-b ${
          isDarkMode
            ? 'bg-[#0F1B2E] border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div role="tablist" aria-label="Check-in sections" className="flex items-center gap-6">
          {subTabs.map(([id, lbl]) => {
            const active = checkInSubTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCheckInSubTab(id)}
                className={`relative py-4 text-sm whitespace-nowrap transition ${
                  active
                    ? isDarkMode
                      ? 'font-black text-white'
                      : 'font-black text-[#0B192C]'
                    : isDarkMode
                      ? 'font-semibold text-slate-400 hover:text-white'
                      : 'font-semibold text-slate-500 hover:text-slate-900'
                }`}
              >
                {lbl}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full"
                    style={{ backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-xs font-bold tabular-nums min-w-0">
          <span className="truncate font-extrabold">{activeTeam.name}</span>
          <span className={isDarkMode ? 'text-white/25' : 'text-slate-300'} aria-hidden="true">·</span>
          <span className={isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}>{inCount} IN</span>
          <span className={isDarkMode ? 'text-white/25' : 'text-slate-300'} aria-hidden="true">·</span>
          <span className={isDarkMode ? 'text-amber-300' : 'text-amber-700'}>{pendingCount} ?</span>
          <span className={isDarkMode ? 'text-white/25' : 'text-slate-300'} aria-hidden="true">·</span>
          <span className={isDarkMode ? 'text-rose-400' : 'text-rose-600'}>{outCount} OUT</span>
        </div>
      </div>

      {/* SUB-TAB 1: DETAILS */}
      {checkInSubTab === 'details' && (
        <div
          className={`lg:flex-1 min-w-0 grid grid-cols-1 lg:grid-cols-12 lg:divide-x ${dividerClass} ${
            isDarkMode ? 'lg:bg-[#0B1424]' : 'lg:bg-white'
          }`}
        >
          {/* LEFT COLS: UNIFIED MATCH DETAILS & SEASON SCHEDULE WORKSPACE */}
          {(() => {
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
                  field === 'homeAway'
                    ? { homeAway: value as HomeAway }
                    : { [field]: value }
                );
              }
            };

            const showLockedView = activeFormKind === 'current' && isDetailsLocked;
            const canSaveDraft = Boolean(draftMatch.date.trim() || draftMatch.opponent.trim());

            return (
              <section
                ref={detailsSectionRef}
                className={`lg:col-span-7 xl:col-span-8 w-full rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-8 xl:p-10 space-y-5 phone-landscape:space-y-3 ${cardSurface} lg:bg-transparent`}
              >
                {/* UNIFIED HEADER OR MODE SWITCHER */}
                {activeFormKind === 'current' ? (
                  <div className={`flex items-center justify-between gap-3 lg:pb-4 lg:border-b ${borderLineClass}`}>
                    <div className="min-w-0">
                      <h2 className="text-base md:text-lg lg:text-xl font-black tracking-tight leading-tight">
                        Match Details
                      </h2>
                      <p className={`text-xs font-semibold mt-0.5 truncate tabular-nums ${subtleText}`}>
                        {isDetailsLocked
                          ? 'Locked · Tap Unlock to edit'
                          : m.date || m.opponent
                            ? [m.date || 'Date TBD', m.homeAway || 'Home'].filter(Boolean).join(' · ')
                            : 'This week’s match & court times'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleDetailsLock}
                      aria-pressed={isDetailsLocked}
                      aria-label={isDetailsLocked ? 'Unlock match details' : 'Lock match details'}
                      className={`min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 transition active:scale-[0.98] ${
                        isDetailsLocked
                          ? 'border-transparent shadow-sm'
                          : isDarkMode
                            ? 'bg-slate-800/80 border-slate-700 text-slate-100 hover:bg-slate-800'
                            : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200/80'
                      }`}
                      style={
                        isDetailsLocked
                          ? isDarkMode
                            ? { backgroundColor: theme.accent400, color: theme.accentText }
                            : { backgroundColor: theme.dark900, color: theme.accent400 }
                          : undefined
                      }
                    >
                      {isDetailsLocked ? (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Unlock</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Lock</span>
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

                    <div className="grid grid-cols-3 gap-3">
                      {[
                        { label: 'Check-In', val: m.checkInTime },
                        { label: 'Doubles', val: m.doublesTime },
                        { label: 'Singles', val: m.singlesTime }
                      ].map((item) => (
                        <div key={item.label} className={`rounded-xl border px-3 py-3 text-center ${mutedSurface}`}>
                          <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                            {item.label}
                          </span>
                          <div className="mt-0.5 text-sm font-extrabold tabular-nums truncate">
                            {item.val || <span className={`font-semibold ${subtleText}`}>—</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 pt-1">
                    <div className="grid grid-cols-2 gap-3 items-start">
                      <div className="block min-w-0">
                        <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>Match Date</span>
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
                        <div className="flex items-center gap-1.5">
                          <span className={`text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>Home / Away</span>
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
                        <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>Opponent</span>
                        <input
                          type="text"
                          value={formValues.opponent}
                          placeholder="Opponent Team"
                          onChange={(e) => handleFieldChange('opponent', e.target.value)}
                          className={`mt-1.5 h-[42px] w-full rounded-xl border px-3 text-base sm:text-sm font-semibold ${inputSurface}`}
                        />
                      </label>
                      <label className="block min-w-0">
                        <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>Location</span>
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

                {/* INTEGRATED UPCOMING SCHEDULE SECTION */}
                <div className={`pt-4 border-t space-y-3 ${borderLineClass}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Calendar className={`w-3.5 h-3.5 shrink-0 ${subtleText}`} />
                      <h3 className={`text-xs font-extrabold uppercase tracking-[0.1em] truncate ${subtleText}`}>
                        Upcoming Schedule
                      </h3>
                    </div>
                    <span className={`text-xs font-semibold tabular-nums shrink-0 ${subtleText}`}>
                      {schedule.length > 0 ? `${schedule.length} queued` : 'Auto-loads on Reset'}
                    </span>
                  </div>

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
                                <span className="truncate">
                                  {item.date || 'Date TBD'}
                                </span>
                                <span className={`font-semibold shrink-0 ${subtleText}`}>
                                  · {item.homeAway}
                                </span>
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
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onLoadScheduledMatch(item.id);
                                  if (isSelected) setFormMode({ kind: 'current' });
                                }}
                                className={`h-8 px-2.5 rounded-lg text-xs font-extrabold border transition active:scale-[0.97] whitespace-nowrap ${
                                  idx === 0 && !isSelected
                                    ? 'border-transparent shadow-sm'
                                    : isDarkMode
                                      ? 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
                                      : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                                }`}
                                style={
                                  idx === 0 && !isSelected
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
                                onClick={() => {
                                  onRemoveScheduledMatch(item.id);
                                  if (isSelected) setFormMode({ kind: 'current' });
                                }}
                                aria-label={`Remove scheduled match ${item.opponent || item.date}`}
                                className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition ${
                                  isDarkMode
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
                      onClick={() => {
                        if (activeFormKind === 'new') {
                          setFormMode({ kind: 'current' });
                        } else {
                          openNewScheduledMatch();
                        }
                      }}
                      className={`h-11 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
                        activeFormKind === 'new'
                          ? 'border-transparent shadow-sm'
                          : isDarkMode
                            ? 'bg-slate-950/70 border-slate-800 text-slate-100 hover:border-slate-700 hover:bg-slate-900'
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                      style={
                        activeFormKind === 'new'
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
                      onClick={() => {
                        setIsPasteOpen((v) => !v);
                        if (activeFormKind === 'new') setFormMode({ kind: 'current' });
                      }}
                      aria-expanded={isPasteOpen}
                      className={`h-11 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
                        isPasteOpen
                          ? 'border-transparent shadow-sm'
                          : isDarkMode
                            ? 'bg-slate-950/70 border-slate-800 text-slate-100 hover:border-slate-700 hover:bg-slate-900'
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                      style={
                        isPasteOpen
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
                </div>
              </section>
            );
          })()}

          {/* RIGHT COLS: DESKTOP MATCHDAY BRIEF TOWER */}
          <aside
            className={`hidden lg:flex lg:col-span-5 xl:col-span-4 flex-col min-w-0 ${
              isDarkMode ? 'bg-[#0F1B2E] text-white' : 'bg-[#F4F6FA] text-slate-900'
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
                Matchday Brief
              </span>
              <span
                className="text-xs font-black uppercase tracking-wider"
                style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
              >
                {m.homeAway || 'Home'}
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
                      onClick={() => {
                        onLoadScheduledMatch(schedule[0].id);
                        setFormMode({ kind: 'current' });
                      }}
                      className="text-[11px] font-extrabold underline underline-offset-2"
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
      )}

      {/* SUB-TAB 2: MESSAGES */}
      {checkInSubTab === 'messages' && (() => {
        const targetPlayers =
          checkInTextMode === 'followup'
            ? activeTeam.players.filter((p) => p.status === 'pending')
            : activeTeam.players;
        const householdGroups = groupPlayersByHousehold(targetPlayers);
        const targetPlayersWithPhones = householdGroups;
        const missingPhoneCount = targetPlayers.filter(
          (p) => p.status === 'pending' && getPlayerPhones(p).length === 0
        ).length;
        const hasActiveRsvp = Boolean(activeTeam.rsvpPollId);
        const isRsvpOpen = hasActiveRsvp && activeRsvpPoll?.isOpen !== false;
        const templateUsesPlayerName = hasPlayerNameTag(activeCheckInTemplate) || isRsvpOpen;
        const contactEntries = householdGroups.map((group) => {
          const pendingMembers = group.players.filter((p) => p.status === 'pending');
          const inInGroup = group.players.filter((p) => p.status === 'in').length;
          const outInGroup = group.players.filter((p) => p.status === 'out').length;
          const allResponded = pendingMembers.length === 0;
          const allOut = outInGroup === group.players.length;
          const allIn = inInGroup === group.players.length;
          const namePlayers = pendingMembers.length > 0 ? pendingMembers : group.players;
          const rsvpIds =
            group.players.length > 1
              ? group.players.map((p) => p.id)
              : group.players[0].id;

          let statusNote: string | undefined;
          let statusTone: 'default' | 'in' | 'out' = 'default';
          if (allIn) {
            statusNote = 'IN';
            statusTone = 'in';
          } else if (allOut) {
            statusNote = 'OUT';
            statusTone = 'out';
          } else if (inInGroup > 0 && outInGroup > 0) {
            statusNote = `${inInGroup} IN · ${outInGroup} OUT`;
            statusTone = 'in';
          } else if (inInGroup > 0) {
            statusNote = `${inInGroup} IN`;
            statusTone = 'in';
          } else if (outInGroup > 0) {
            statusNote = `${outInGroup} OUT`;
            statusTone = 'out';
          } else if (group.players.length > 1) {
            statusNote = `${group.players.length} players`;
          }

          const disabledReason = allIn
            ? group.players.length > 1
              ? 'All players in household are already marked IN'
              : 'Player is already marked IN'
            : allOut
              ? group.players.length > 1
                ? 'All players in household are marked OUT'
                : 'Player is marked OUT'
              : allResponded
                ? 'All players in household have responded'
                : undefined;

          return {
            entryKey: group.id,
            displayName: group.displayName,
            player: group.players[0],
            players: group.players,
            phones: group.phones,
            message: buildPersonalizedCheckInMessage(
              activeCheckInTemplate,
              activeTeam,
              namePlayers.map((p) => p.name),
              isRsvpOpen ? getPlayerRsvpUrl(rsvpIds) : undefined
            ),
            wasSent: group.players.every((p) => textedKeys.has(`${checkInTextMode}:${p.id}`)),
            disabled: allResponded,
            disabledReason,
            statusNote,
            statusTone
          };
        });

        return (
          <div
            className={`lg:flex-1 min-w-0 grid grid-cols-1 phone-landscape:grid-cols-2 lg:grid-cols-12 gap-3.5 md:gap-4 phone-landscape:gap-3 lg:gap-0 lg:divide-x ${dividerClass} ${
              isDarkMode ? 'lg:bg-[#0B1424]' : 'lg:bg-white'
            }`}
          >
            <section
              className={`lg:col-span-5 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-6 xl:p-8 flex flex-col gap-3.5 phone-landscape:gap-2.5 ${cardSurface} lg:bg-transparent`}
            >
              <div className="flex items-start justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-base md:text-lg font-black tracking-tight">Check-In Messages</h2>
                  <p className={`text-xs mt-0.5 leading-snug ${subtleText}`}>
                    {checkInTextMode === 'initial'
                      ? 'Availability check-in text for parents'
                      : `Follow-up reminder for ${pendingCount} pending player${pendingCount === 1 ? '' : 's'}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTemplateTab(checkInTextMode === 'followup' ? 'followup' : 'availability');
                    openSettingsModal('templates');
                  }}
                  {...btnProps('secondary', 'sm', 'shrink-0')}
                >
                  Edit Template
                </button>
              </div>

              <div
                role="tablist"
                aria-label="Check-in message type"
                className={`shrink-0 grid grid-cols-2 p-1 rounded-xl gap-1 ${segmentedTrack}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={checkInTextMode === 'initial'}
                  onClick={() => setCheckInTextMode('initial')}
                  {...segmentedTabProps(checkInTextMode === 'initial', 'py-2 text-sm')}
                >
                  Availability
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={checkInTextMode === 'followup'}
                  onClick={() => setCheckInTextMode('followup')}
                  {...segmentedTabProps(checkInTextMode === 'followup', 'py-2 text-sm tabular-nums')}
                >
                  Follow-Up ({pendingCount})
                </button>
              </div>

              {!isDetailsLocked && (
                <MessageLockNotice
                  message="Lock Match Details before sending or copying messages."
                  actions={[
                    {
                      label: 'Review & Lock',
                      onClick: () => setCheckInSubTab('details')
                    }
                  ]}
                  isDarkMode={isDarkMode}
                />
              )}

              {/* ONE-TAP PARENT RSVP LINK BAR */}
              <div
                className={`rounded-xl border p-3.5 space-y-3 shrink-0 ${mutedSurface}`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <LinkIcon className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      <span className="text-sm font-extrabold tracking-tight truncate">
                        Parent RSVP Link
                      </span>
                    </div>
                    <p className={`text-xs font-medium mt-0.5 leading-snug tabular-nums ${subtleText}`}>
                      {!isCloudSignedIn
                        ? 'Sign in with Google to share a no-login RSVP link.'
                        : hasActiveRsvp
                          ? isRsvpOpen
                            ? `${rsvpResponseCount}/${activeTeam.players.length} responded · Auto-attached to texts`
                            : `${rsvpResponseCount}/${activeTeam.players.length} responded · Link paused`
                          : 'Parents tap IN, OUT, or hours — no login needed.'}
                    </p>
                  </div>

                  {!isCloudSignedIn ? (
                    <button
                      type="button"
                      onClick={() => openSettingsModal('sync')}
                      className={`h-9 px-3 rounded-xl border text-xs font-extrabold shrink-0 transition active:scale-[0.98] ${
                        isDarkMode
                          ? 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
                          : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      Sign In
                    </button>
                  ) : !hasActiveRsvp ? (
                    <button
                      type="button"
                      disabled={isRsvpBusy}
                      onClick={onCreateRsvpLink}
                      className="h-9 px-3.5 rounded-xl text-xs font-extrabold shrink-0 shadow-sm transition active:scale-[0.98] disabled:opacity-50"
                      style={
                        isDarkMode
                          ? { backgroundColor: theme.accent400, color: theme.accentText }
                          : { backgroundColor: theme.dark900, color: theme.accent400 }
                      }
                    >
                      {isRsvpBusy ? 'Creating…' : 'Create Link'}
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isRsvpBusy}
                        onClick={onToggleRsvpOpen}
                        aria-pressed={isRsvpOpen}
                        aria-label={isRsvpOpen ? 'Disable RSVP link' : 'Enable RSVP link'}
                        title={isRsvpOpen ? 'Tap to disable RSVP link' : 'Tap to enable RSVP link'}
                        className={`h-8 px-2.5 rounded-lg border text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 transition active:scale-[0.97] disabled:opacity-50 ${
                          isRsvpOpen
                            ? isDarkMode
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100/80'
                            : isDarkMode
                              ? 'bg-amber-500/15 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                              : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100/80'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isRsvpOpen ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        <span>{isRsvpOpen ? 'Live' : 'Disabled'}</span>
                      </button>

                      <div ref={rsvpMenuRef} className="relative">
                        <button
                          type="button"
                          onClick={() => setIsRsvpMenuOpen((v) => !v)}
                          aria-expanded={isRsvpMenuOpen}
                          aria-label="More RSVP link options"
                          className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition ${
                            isRsvpMenuOpen
                              ? isDarkMode
                                ? 'bg-slate-800 border-slate-600 text-white'
                                : 'bg-slate-200 border-slate-300 text-slate-900'
                              : isDarkMode
                                ? 'bg-slate-900/70 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800'
                                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {isRsvpMenuOpen && (
                          <div
                            role="menu"
                            className={`absolute right-0 top-full mt-1.5 z-30 w-52 rounded-xl border p-1 shadow-xl ${
                              isDarkMode
                                ? 'bg-slate-900 border-slate-700 text-slate-100'
                                : 'bg-white border-slate-200 text-slate-900'
                            }`}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              disabled={isRsvpBusy}
                              onClick={() => {
                                setIsRsvpMenuOpen(false);
                                onToggleRsvpOpen();
                              }}
                              className={`w-full px-3 py-2 rounded-lg text-left text-xs font-bold flex items-center gap-2 transition disabled:opacity-50 ${
                                isDarkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                              }`}
                            >
                              {isRsvpOpen ? <Lock className="w-3.5 h-3.5 shrink-0" /> : <Unlock className="w-3.5 h-3.5 shrink-0" />}
                              <span>{isRsvpOpen ? 'Disable Link' : 'Enable Link'}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              disabled={isRsvpBusy}
                              onClick={() => {
                                setIsRsvpMenuOpen(false);
                                onCreateRsvpLink();
                              }}
                              className={`w-full px-3 py-2 rounded-lg text-left flex items-start gap-2 transition disabled:opacity-50 ${
                                isDarkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                              }`}
                            >
                              <RefreshCw className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <div className="text-xs font-bold leading-tight">Generate New Link</div>
                                <div className={`text-[11px] font-medium mt-0.5 ${subtleText}`}>
                                  Replaces current link
                                </div>
                              </div>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {isCloudSignedIn && hasActiveRsvp && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={onCopyRsvpLink}
                      className="h-10 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm transition active:scale-[0.98]"
                      style={
                        isDarkMode
                          ? { backgroundColor: theme.accent400, color: theme.accentText }
                          : { backgroundColor: theme.dark900, color: theme.accent400 }
                      }
                    >
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      <span>Copy Link</span>
                    </button>
                    <button
                      type="button"
                      onClick={onPreviewRsvp}
                      className={`h-10 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
                        isDarkMode
                          ? 'bg-slate-900/80 border-slate-700 text-slate-100 hover:bg-slate-800'
                          : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>Preview</span>
                    </button>
                  </div>
                )}
              </div>

              <HighlightedMessagePreview
                message={activeCheckInMessage}
                isDarkMode={isDarkMode}
                theme={theme}
                mutedSurface={mutedSurface}
                className="flex-1"
              />

              <div className={`mt-auto pt-3 border-t flex justify-end shrink-0 ${borderLineClass}`}>
                {isDetailsLocked ? (
                  <button
                    type="button"
                    onClick={() => copyPlainText(activeCheckInMessage, 'Check-in text')}
                    aria-label="Copy message"
                    {...btnProps('primary', 'sm')}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Message</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    aria-label="Copy message (lock Match Details first)"
                    title="Lock Match Details to enable copying"
                    className={`min-h-[34px] px-3 py-1.5 rounded-full text-xs font-extrabold border inline-flex items-center justify-center gap-1.5 cursor-not-allowed ${
                      isDarkMode
                        ? 'bg-slate-800/50 border-slate-800 text-slate-500 opacity-70'
                        : 'bg-slate-100 border-slate-200 text-slate-400 opacity-80'
                    }`}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Message</span>
                  </button>
                )}
              </div>
            </section>

            <section
              className={`lg:col-span-7 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-6 xl:p-8 flex flex-col gap-3.5 phone-landscape:gap-2.5 ${cardSurface} ${
                isDarkMode ? 'lg:bg-[#0F1B2E]/65' : 'lg:bg-[#F4F6FA]'
              }`}
            >
              <div className="flex items-start justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-base md:text-lg font-black tracking-tight">Contacts</h3>
                  <p className={`text-xs mt-0.5 leading-snug ${subtleText}`}>
                    {!isDetailsLocked
                      ? 'Lock Match Details to enable texting'
                      : templateUsesPlayerName
                        ? 'Name fills automatically · Tap Text to message'
                        : 'Tap Text to message contacts'}
                  </p>
                </div>
                {targetPlayersWithPhones.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openSettingsModal('roster')}
                    {...btnProps('secondary', 'sm', 'shrink-0')}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Edit Phones</span>
                  </button>
                )}
              </div>

              <div className="flex-1 flex flex-col">
                {targetPlayers.length === 0 ? (
                  <p className={`text-xs py-2 ${subtleText}`}>
                    {checkInTextMode === 'followup'
                      ? 'Everyone has responded — no pending players to text.'
                      : 'No players on roster yet.'}
                  </p>
                ) : targetPlayersWithPhones.length === 0 ? (
                  <div className={`rounded-xl border p-3 flex items-center justify-between gap-2.5 ${mutedSurface}`}>
                    <p className={`text-xs leading-snug ${subtleText}`}>
                      Add contact numbers in Roster &amp; Contacts to send texts in one tap.
                    </p>
                    <button
                      type="button"
                      onClick={() => openSettingsModal('roster')}
                      {...btnProps('primary', 'sm', 'shrink-0')}
                    >
                      Add Phones
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex-1">
                      <PlayerTextRows
                        key={`${activeTeam.id}-${checkInTextMode}`}
                        entries={contactEntries}
                        showPersonalizedCopy={templateUsesPlayerName}
                        onMarkSent={markHouseholdTexted}
                        onCopyPersonalized={(label, msg) => copyPlainText(msg, `${label} message`)}
                        disabled={!isDetailsLocked}
                        disabledReason="Lock Match Details to enable texting"
                        tabletTwoCol={true}
                        isDarkMode={isDarkMode}
                        ui={ui}
                      />
                    </div>
                    {missingPhoneCount > 0 && (
                      <div className={`mt-auto pt-3 border-t flex items-center justify-between gap-2 text-xs tabular-nums ${borderLineClass} ${subtleText}`}>
                        <span>
                          {missingPhoneCount} {missingPhoneCount === 1 ? 'player has' : 'players have'} no phone saved
                        </span>
                        <button
                          type="button"
                          onClick={() => openSettingsModal('roster')}
                          className="font-bold underline underline-offset-2"
                        >
                          Add Phones
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        );
      })()}

      {/* SUB-TAB 3: PLAYERS */}
      {checkInSubTab === 'players' && (
        <div
          className={`lg:flex-1 min-w-0 grid grid-cols-1 lg:grid-cols-12 lg:divide-x ${dividerClass} ${
            isDarkMode ? 'lg:bg-[#0B1424]' : 'lg:bg-white'
          }`}
        >
          {/* LEFT COLS: ROSTER AVAILABILITY MATRIX */}
          <section
            className={`lg:col-span-7 xl:col-span-8 w-full rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-8 xl:p-10 space-y-4 phone-landscape:space-y-2.5 ${cardSurface} lg:bg-transparent`}
          >
            <div className={`flex items-center justify-between gap-2 sm:gap-3 lg:pb-4 lg:border-b ${borderLineClass}`}>
              <div className="min-w-0 flex-1">
                <h2 className="text-[15px] sm:text-base md:text-lg lg:text-xl font-black tracking-tight leading-tight">
                  Player Availability
                </h2>
                <p className={`text-xs mt-0.5 tabular-nums truncate ${subtleText}`}>
                  {inCount} IN · {pendingCount}{' '}
                  <span className="sm:hidden">?</span>
                  <span className="hidden sm:inline">Pending</span>
                  {' '}· {outCount} OUT
                  {(() => {
                    const noteCount = activeTeam.players.filter((p) => Boolean(p.rsvpNote)).length;
                    if (noteCount === 0) return null;
                    return (
                      <span className={isDarkMode ? ' text-amber-300 font-bold' : ' text-amber-700 font-bold'}>
                        {' '}· {noteCount} {noteCount === 1 ? 'note' : 'notes'}
                      </span>
                    );
                  })()}
                </p>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
                <span className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider ${subtleText}`}>
                  All
                </span>
                <AvailabilitySlideToggle
                  value={
                    activeTeam.players.length > 0 && inCount === activeTeam.players.length
                      ? 'in'
                      : activeTeam.players.length > 0 && pendingCount === activeTeam.players.length
                        ? 'pending'
                        : activeTeam.players.length > 0 && outCount === activeTeam.players.length
                          ? 'out'
                          : null
                  }
                  onChange={markAllStatus}
                  ariaLabel="Set availability for all players"
                  targetName="all players"
                  segmentedTrack={segmentedTrack}
                  subtleText={subtleText}
                />
              </div>
            </div>

            <div className={`divide-y md:divide-y-0 md:grid md:grid-cols-2 md:gap-x-6 phone-landscape:divide-y-0 phone-landscape:grid phone-landscape:grid-cols-2 phone-landscape:gap-x-4 lg:block lg:divide-y xl:grid xl:grid-cols-2 xl:divide-y-0 xl:gap-x-8 ${dividerClass}`}>
              {activeTeam.players.length === 0 ? (
                <p className={`py-6 text-center text-sm md:col-span-2 phone-landscape:col-span-2 ${subtleText}`}>
                  No players on roster yet. Add players in Settings.
                </p>
              ) : (
                activeTeam.players.map((p) => (
                  <div
                    key={p.id}
                    className={`py-3 md:py-3.5 phone-landscape:py-2 md:border-b phone-landscape:border-b lg:border-b-0 xl:border-b space-y-2 ${borderLineClass}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span className="text-[15px] font-bold leading-snug break-words">{p.name}</span>
                          {p.gender && (
                            <span className={`text-xs font-bold shrink-0 ${subtleText}`}>
                              {p.gender}
                            </span>
                          )}
                          {p.status === 'in' && p.availabilityWindow && p.availabilityWindow !== 'full' && (
                            <button
                              type="button"
                              onClick={() => onClearPlayerWindow(p.id)}
                              title="Tap to clear hour restriction (mark available both hours)"
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 transition ${
                                isDarkMode
                                  ? 'bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                                  : 'bg-sky-100 text-sky-800 hover:bg-sky-200/80'
                              }`}
                            >
                              {p.availabilityWindow} only ×
                            </button>
                          )}
                        </div>
                      </div>
                      <AvailabilitySlideToggle
                        value={p.status}
                        onChange={(nextStatus) => setPlayerStatus(p.id, nextStatus)}
                        ariaLabel={`Availability for ${p.name}`}
                        targetName={p.name}
                        segmentedTrack={segmentedTrack}
                        subtleText={subtleText}
                      />
                    </div>
                    {p.rsvpNote && (
                      <div
                        className={`flex items-start justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs leading-snug ${
                          isDarkMode
                            ? 'bg-amber-500/12 border-amber-400/30 text-amber-100'
                            : 'bg-amber-50 border-amber-200 text-amber-950'
                        }`}
                      >
                        <div className="flex items-start gap-1.5 min-w-0 flex-1">
                          <MessageSquare
                            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                              isDarkMode ? 'text-amber-300' : 'text-amber-600'
                            }`}
                          />
                          <span className="font-semibold break-words">&ldquo;{p.rsvpNote}&rdquo;</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onClearPlayerNote(p.id)}
                          aria-label={`Dismiss note for ${p.name}`}
                          title="Dismiss note"
                          className={`w-6 h-6 -mr-1 -my-0.5 rounded-md inline-flex items-center justify-center shrink-0 transition ${
                            isDarkMode
                              ? 'text-amber-300/80 hover:text-amber-100 hover:bg-amber-400/20'
                              : 'text-amber-700/70 hover:text-amber-950 hover:bg-amber-200/70'
                          }`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          {/* RIGHT COLS: DESKTOP ROLL-CALL DESK TOWER */}
          <aside
            className={`hidden lg:flex lg:col-span-5 xl:col-span-4 flex-col min-w-0 ${
              isDarkMode ? 'bg-[#0F1B2E] text-white' : 'bg-[#F4F6FA] text-slate-900'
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
                Roll Call Desk
              </span>
              <span
                className={`text-xs font-bold tabular-nums ${
                  isDarkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {activeTeam.players.length} Roster
              </span>
            </div>

            <div className="flex-1 px-6 py-7 flex flex-col gap-6">
              <div className="space-y-2.5">
                <div className="flex items-baseline gap-2.5 tabular-nums">
                  <span
                    className="text-5xl font-black tracking-tight leading-none"
                    style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                  >
                    {inCount}
                  </span>
                  <span
                    className={`text-sm font-bold ${
                      isDarkMode ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    of {activeTeam.players.length} available
                  </span>
                </div>
                {activeTeam.players.length > 0 && (
                  <div
                    className={`h-2.5 rounded-full overflow-hidden flex ${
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

              <div
                className={`space-y-5 flex-1 border-t pt-5 ${
                  isDarkMode ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                {[
                  {
                    label: 'Playing · IN',
                    list: inPlayers,
                    tone: isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
                  },
                  {
                    label: 'Waiting · ?',
                    list: pendingPlayers,
                    tone: isDarkMode ? 'text-amber-300' : 'text-amber-700'
                  },
                  {
                    label: 'Unavailable · OUT',
                    list: outPlayers,
                    tone: isDarkMode ? 'text-rose-400' : 'text-rose-600'
                  }
                ].map((group) => (
                  <div key={group.label} className="space-y-1">
                    <div className={`text-[11px] font-extrabold uppercase tracking-wider tabular-nums ${group.tone}`}>
                      {group.label} ({group.list.length})
                    </div>
                    {group.list.length === 0 ? (
                      <div className={`text-xs ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>None</div>
                    ) : (
                      <div
                        className={`text-sm font-semibold leading-relaxed ${
                          isDarkMode ? 'text-slate-100' : 'text-slate-800'
                        }`}
                      >
                        {group.list.map((pl) => pl.name).join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div
              className={`px-6 py-4 border-t flex items-center justify-between gap-2 shrink-0 ${
                isDarkMode ? 'border-white/10' : 'border-slate-200'
              }`}
            >
              <span
                className={`text-xs font-semibold truncate ${
                  isDarkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {pendingCount > 0 ? `${pendingCount} still waiting` : 'All responses in'}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (pendingCount > 0) setCheckInTextMode('followup');
                  setCheckInSubTab('messages');
                }}
                {...btnProps('primary', 'sm', 'shrink-0')}
              >
                <span>{pendingCount > 0 ? `Follow Up (${pendingCount})` : 'Messages'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
