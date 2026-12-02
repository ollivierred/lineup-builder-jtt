import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';
import type {
  AppTheme,
  CheckInSubTab,
  CheckInTextMode,
  MatchInfo,
  PlayerStatus,
  RosterFilter,
  SettingsTab,
  StepId,
  Team,
  TemplateKey,
  UiStyles
} from '../types';
import {
  buildPersonalizedCheckInMessage,
  buildSmsHref,
  formatTimeInput,
  sanitizeSmsNumber
} from '../utils/teamHelpers';
import { ArrowRight, Check, Copy, Lock, MessageSquare, Phone, Unlock } from './Icons';
import { MatchDatePicker } from './MatchDatePicker';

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

interface CheckInTabProps {
  activeTeam: Team;
  teamCount: number;
  checkInSubTab: CheckInSubTab;
  setCheckInSubTab: (tab: CheckInSubTab) => void;
  checkInTextMode: CheckInTextMode;
  setCheckInTextMode: (mode: CheckInTextMode) => void;
  rosterFilter: RosterFilter;
  setRosterFilter: (filter: RosterFilter) => void;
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
  markAllStatus: (status: PlayerStatus) => void;
  copyPlainText: (text: string, label?: string) => void;
  setSettingsTemplateTab: (tab: TemplateKey) => void;
  openSettingsModal: (tab?: SettingsTab) => void;
  navigateStep: (step: StepId) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function CheckInTab({
  activeTeam,
  teamCount,
  checkInSubTab,
  setCheckInSubTab,
  checkInTextMode,
  setCheckInTextMode,
  rosterFilter,
  setRosterFilter,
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
  markAllStatus,
  copyPlainText,
  setSettingsTemplateTab,
  openSettingsModal,
  navigateStep,
  isDarkMode,
  theme,
  ui
}: CheckInTabProps) {
  const m = activeTeam.matchInfo;
  const { cardSurface, mutedSurface, inputSurface, subtleText, btnProps } = ui;
  const doublesTimeRef = useRef<HTMLInputElement | null>(null);
  const singlesTimeRef = useRef<HTMLInputElement | null>(null);
  const [textedKeys, setTextedKeys] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setTextedKeys(new Set());
  }, [activeTeam.id]);

  const markPlayerTexted = (playerId: string) => {
    const key = `${checkInTextMode}:${playerId}`;
    setTextedKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const subTabs: Array<[CheckInSubTab, string]> = [
    ['details', 'Details'],
    ['messages', 'Messages'],
    ['players', 'Players']
  ];

  const filterTabs: Array<[RosterFilter, string]> = [
    ['all', `All (${activeTeam.players.length})`],
    ['in', `IN (${inCount})`],
    ['pending', `? (${pendingCount})`],
    ['out', `OUT (${outCount})`]
  ];

  return (
    <div className="space-y-3.5">
      <div
        role="tablist"
        aria-label="Check-in sections"
        className={`grid grid-cols-3 p-1 rounded-2xl border shadow-sm gap-1 ${cardSurface}`}
      >
        {subTabs.map(([id, lbl]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={checkInSubTab === id}
            onClick={() => setCheckInSubTab(id)}
            className="min-h-[38px] py-2 px-1.5 rounded-xl text-sm transition truncate font-bold"
            style={
              checkInSubTab === id
                ? { backgroundColor: theme.dark900, color: theme.accent400 }
                : { color: isDarkMode ? '#94A3B8' : '#475569' }
            }
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: DETAILS */}
      {checkInSubTab === 'details' && (
        <section className={`rounded-2xl border shadow-sm p-4 space-y-3 ${cardSurface}`}>
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="text-base font-extrabold truncate">{activeTeam.name}</h2>
              <p className={`text-xs font-semibold mt-0.5 leading-snug ${subtleText}`}>
                {isDetailsLocked ? 'Match Details · Locked' : 'Match Details'}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleDetailsLock}
              aria-pressed={isDetailsLocked}
              aria-label={isDetailsLocked ? 'Unlock match details' : 'Lock match details'}
              {...btnProps(isDetailsLocked ? 'primary' : 'secondary', 'sm', 'shrink-0')}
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

          {isDetailsLocked ? (
            <div className="space-y-2.5 pt-1">
              <div className="grid grid-cols-2 gap-2.5">
                <div className={`rounded-xl border px-3 py-2.5 ${mutedSurface}`}>
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Match Date
                  </span>
                  <div className="mt-0.5 text-sm font-extrabold truncate">
                    {m.date || <span className={`font-semibold ${subtleText}`}>Not set</span>}
                  </div>
                </div>
                <div className={`rounded-xl border px-3 py-2.5 ${mutedSurface}`}>
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Home / Away
                  </span>
                  <div className="mt-0.5 text-sm font-extrabold truncate">{m.homeAway || 'Home'}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className={`rounded-xl border px-3 py-2.5 ${mutedSurface}`}>
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Opponent
                  </span>
                  <div className="mt-0.5 text-sm font-extrabold truncate">
                    {m.opponent || <span className={`font-semibold ${subtleText}`}>Not set</span>}
                  </div>
                </div>
                <div className={`rounded-xl border px-3 py-2.5 ${mutedSurface}`}>
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Location
                  </span>
                  <div className="mt-0.5 text-sm font-extrabold truncate">
                    {m.location || <span className={`font-semibold ${subtleText}`}>Not set</span>}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { label: 'Check-In', val: m.checkInTime },
                  { label: 'Doubles', val: m.doublesTime },
                  { label: 'Singles', val: m.singlesTime }
                ].map((item) => (
                  <div key={item.label} className={`rounded-xl border px-2.5 py-2.5 text-center ${mutedSurface}`}>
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
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-2.5 items-start">
                <div className="block min-w-0">
                  <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>Match Date</span>
                  <MatchDatePicker
                    value={m.date}
                    onChange={updateMatchDate}
                    teamCount={teamCount}
                    inputSurface={inputSurface}
                    cardSurface={cardSurface}
                    isDarkMode={isDarkMode}
                    theme={theme}
                    btnProps={btnProps}
                  />
                </div>
                <div className="block min-w-0">
                  <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>Home / Away</span>
                  <div
                    role="group"
                    aria-label="Home or Away"
                    className={`mt-1.5 h-[42px] grid grid-cols-2 p-1 rounded-xl border ${
                      isDarkMode ? 'bg-slate-950 border-slate-700' : 'bg-slate-100 border-slate-200'
                    }`}
                  >
                    {(['Home', 'Away'] as const).map((opt) => {
                      const active = (m.homeAway || 'Home') === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          aria-pressed={active}
                          onClick={() => updateMatchInfo('homeAway', opt)}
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
              <div className="grid grid-cols-2 gap-2.5 items-start">
                <label className="block min-w-0">
                  <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>Opponent</span>
                  <input
                    type="text"
                    value={m.opponent}
                    placeholder="Opponent Team"
                    onChange={(e) => updateMatchInfo('opponent', e.target.value)}
                    className={`mt-1.5 h-[42px] w-full rounded-xl border px-3 text-base sm:text-sm font-semibold ${inputSurface}`}
                  />
                </label>
                <label className="block min-w-0">
                  <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>Location</span>
                  <input
                    type="text"
                    value={m.location}
                    placeholder="Club / Courts"
                    onChange={(e) => updateMatchInfo('location', e.target.value)}
                    className={`mt-1.5 h-[42px] w-full rounded-xl border px-3 text-base sm:text-sm font-semibold ${inputSurface}`}
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2.5 items-start">
                <TimeInput
                  key={`${activeTeam.id}-checkInTime`}
                  label="Check-In"
                  value={m.checkInTime}
                  placeholder="3:45 PM"
                  enterKeyHint="next"
                  nextInputRef={doublesTimeRef}
                  onCommit={(val) => updateMatchInfo('checkInTime', val)}
                  inputSurface={inputSurface}
                  subtleText={subtleText}
                />
                <TimeInput
                  key={`${activeTeam.id}-doublesTime`}
                  inputRef={doublesTimeRef}
                  label="Doubles"
                  value={m.doublesTime}
                  placeholder="4:00 PM"
                  enterKeyHint="next"
                  nextInputRef={singlesTimeRef}
                  onCommit={(val) => updateMatchInfo('doublesTime', val)}
                  inputSurface={inputSurface}
                  subtleText={subtleText}
                />
                <TimeInput
                  key={`${activeTeam.id}-singlesTime`}
                  inputRef={singlesTimeRef}
                  label="Singles"
                  value={m.singlesTime}
                  placeholder="5:00 PM"
                  enterKeyHint="done"
                  onCommit={(val) => updateMatchInfo('singlesTime', val)}
                  inputSurface={inputSurface}
                  subtleText={subtleText}
                />
              </div>
            </div>
          )}
        </section>
      )}

      {checkInSubTab === 'details' && (
        <button
          type="button"
          onClick={() => setCheckInSubTab('messages')}
          {...btnProps('primary', 'lg', 'w-full shadow-md')}
        >
          <span>Next: Messages</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      )}

      {/* SUB-TAB 2: MESSAGES */}
      {checkInSubTab === 'messages' && (() => {
        const targetPlayers =
          checkInTextMode === 'followup'
            ? activeTeam.players.filter((p) => p.status === 'pending')
            : activeTeam.players;
        const targetPlayersWithPhone = targetPlayers.filter((p) => Boolean(sanitizeSmsNumber(p.parentPhone || '')));
        const missingPhoneCount = Math.max(0, targetPlayers.length - targetPlayersWithPhone.length);

        return (
          <div className="space-y-3.5">
            <section className={`rounded-2xl border shadow-sm p-4 space-y-3 ${cardSurface}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold">Check-In Messages</h2>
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
                className={`grid grid-cols-2 p-1 rounded-xl ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={checkInTextMode === 'initial'}
                  onClick={() => setCheckInTextMode('initial')}
                  className={`py-2 rounded-lg text-sm transition ${
                    checkInTextMode === 'initial'
                      ? 'bg-white text-slate-900 font-bold shadow-sm'
                      : isDarkMode
                        ? 'font-semibold text-slate-300 hover:text-white'
                        : 'font-semibold text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Availability
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={checkInTextMode === 'followup'}
                  onClick={() => setCheckInTextMode('followup')}
                  className={`py-2 rounded-lg text-sm transition ${
                    checkInTextMode === 'followup'
                      ? 'bg-white text-slate-900 font-bold shadow-sm'
                      : isDarkMode
                        ? 'font-semibold text-slate-300 hover:text-white'
                        : 'font-semibold text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Follow-Up ({pendingCount})
                </button>
              </div>

              <pre className={`p-3.5 rounded-xl border text-sm font-sans whitespace-pre-wrap leading-relaxed select-all ${mutedSurface}`}>
                {activeCheckInMessage}
              </pre>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => copyPlainText(activeCheckInMessage, 'Check-in text')}
                  aria-label="Copy message"
                  {...btnProps('secondary', 'sm')}
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Message</span>
                </button>
              </div>
            </section>

            <section className={`rounded-2xl border shadow-sm p-4 space-y-3 ${cardSurface}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold">Text Parent</h3>
                  <p className={`text-xs mt-0.5 leading-snug ${subtleText}`}>
                    Opens an individual text pre-filled with each player&apos;s first name
                  </p>
                </div>
                {targetPlayersWithPhone.length > 0 && (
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

              {targetPlayers.length === 0 ? (
                <p className={`text-xs py-2 ${subtleText}`}>
                  {checkInTextMode === 'followup'
                    ? 'Everyone has responded — no pending players to text.'
                    : 'No players on roster yet.'}
                </p>
              ) : targetPlayersWithPhone.length === 0 ? (
                <div className={`rounded-xl border p-3 flex items-center justify-between gap-2.5 ${mutedSurface}`}>
                  <p className={`text-xs leading-snug ${subtleText}`}>
                    Add parent phone numbers in Roster to send 1-on-1 texts in one tap.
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
                  <div className="divide-y divide-slate-200/30">
                    {targetPlayersWithPhone.map((p) => {
                      const personalMsg = buildPersonalizedCheckInMessage(
                        activeCheckInTemplate,
                        activeTeam,
                        p.name
                      );
                      const smsHref = buildSmsHref([p.parentPhone || ''], personalMsg);
                      const wasSent = textedKeys.has(`${checkInTextMode}:${p.id}`);
                      return (
                        <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-extrabold truncate">{p.name}</div>
                            <div className={`text-xs font-medium ${subtleText}`}>{p.parentPhone}</div>
                          </div>
                          <a
                            href={smsHref}
                            onClick={() => markPlayerTexted(p.id)}
                            aria-label={`Text ${p.name}'s parent`}
                            {...btnProps('secondary', 'sm', 'shrink-0')}
                            className={
                              wasSent
                                ? `inline-flex items-center justify-center gap-1.5 rounded-full font-extrabold text-xs px-3 py-1.5 border shrink-0 transition ${
                                    isDarkMode
                                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                                      : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  }`
                                : btnProps('secondary', 'sm', 'shrink-0').className
                            }
                          >
                            {wasSent ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Sent</span>
                              </>
                            ) : (
                              <>
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>Text</span>
                              </>
                            )}
                          </a>
                        </div>
                      );
                    })}
                  </div>
                  {missingPhoneCount > 0 && (
                    <div className={`pt-1 flex items-center justify-between gap-2 text-xs ${subtleText}`}>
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
            </section>

            <button
              type="button"
              onClick={() => setCheckInSubTab('players')}
              {...btnProps('primary', 'lg', 'w-full shadow-md')}
            >
              <span>Next: Players</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        );
      })()}

      {/* SUB-TAB 3: PLAYERS */}
      {checkInSubTab === 'players' && (
        <section className={`rounded-2xl border shadow-sm p-4 space-y-3 ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold">Player Availability</h2>
              <p className={`text-xs mt-0.5 ${subtleText}`}>
                {inCount} IN • {pendingCount} Pending • {outCount} OUT
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => markAllStatus('in')} {...btnProps('secondary', 'sm')}>
                All In
              </button>
              <button type="button" onClick={() => markAllStatus('pending')} {...btnProps('secondary', 'sm')}>
                Reset ?
              </button>
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter players by availability"
            className={`grid grid-cols-4 p-1 rounded-xl gap-1 ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}
          >
            {filterTabs.map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                aria-pressed={rosterFilter === id}
                onClick={() => setRosterFilter(id)}
                className={`py-2 px-1 rounded-lg text-xs truncate transition ${
                  rosterFilter === id
                    ? 'bg-white text-slate-900 font-extrabold shadow-sm'
                    : isDarkMode
                      ? 'font-semibold text-slate-300 hover:text-white'
                      : 'font-semibold text-slate-600 hover:text-slate-900'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="divide-y divide-slate-200/30">
            {(() => {
              const filteredPlayers = activeTeam.players.filter(
                (p) => rosterFilter === 'all' || p.status === rosterFilter
              );
              if (filteredPlayers.length === 0) {
                return (
                  <p className={`py-6 text-center text-sm ${subtleText}`}>
                    {activeTeam.players.length === 0
                      ? 'No players on roster yet. Add players in Settings.'
                      : 'No players match this filter.'}
                  </p>
                );
              }
              return filteredPlayers.map((p) => {
                const hasPhone = Boolean(sanitizeSmsNumber(p.parentPhone || ''));
                const playerSmsHref = hasPhone
                  ? buildSmsHref(
                      [p.parentPhone || ''],
                      buildPersonalizedCheckInMessage(activeCheckInTemplate, activeTeam, p.name)
                    )
                  : '';
                return (
                  <div key={p.id} className="py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                      <span className="text-[15px] font-bold leading-snug break-words">{p.name}</span>
                      {p.gender && (
                        <span className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 ${mutedSurface}`}>
                          {p.gender}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {hasPhone && (
                        <a
                          href={playerSmsHref}
                          aria-label={`Text ${p.name}'s parent`}
                          title={`Text ${p.name}'s parent (${p.parentPhone})`}
                          className={`w-8 h-8 rounded-full border flex items-center justify-center transition ${
                            isDarkMode
                              ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <div
                        role="group"
                        aria-label={`Availability for ${p.name}`}
                        className={`inline-flex rounded-full p-0.5 shrink-0 border border-slate-200/40 ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}
                      >
                        <button
                          type="button"
                          aria-label={`Mark ${p.name} IN`}
                          aria-pressed={p.status === 'in'}
                          onClick={() => setPlayerStatus(p.id, 'in')}
                          className={`px-2.5 py-1.5 rounded-full text-xs font-extrabold transition ${
                            p.status === 'in' ? 'bg-emerald-500 text-white shadow-sm' : subtleText
                          }`}
                        >
                          IN
                        </button>
                        <button
                          type="button"
                          aria-label={`Mark ${p.name} pending`}
                          aria-pressed={p.status === 'pending'}
                          onClick={() => setPlayerStatus(p.id, 'pending')}
                          className={`px-2.5 py-1.5 rounded-full text-xs font-extrabold transition ${
                            p.status === 'pending' ? 'bg-amber-400 text-slate-900 shadow-sm' : subtleText
                          }`}
                        >
                          ?
                        </button>
                        <button
                          type="button"
                          aria-label={`Mark ${p.name} OUT`}
                          aria-pressed={p.status === 'out'}
                          onClick={() => setPlayerStatus(p.id, 'out')}
                          className={`px-2.5 py-1.5 rounded-full text-xs font-extrabold transition ${
                            p.status === 'out' ? 'bg-rose-500 text-white shadow-sm' : subtleText
                          }`}
                        >
                          OUT
                        </button>
                      </div>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </section>
      )}

      {checkInSubTab === 'players' && (
        <button
          type="button"
          onClick={() => navigateStep(2)}
          {...btnProps('primary', 'lg', 'w-full shadow-md')}
        >
          <span>Next: Lineup</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
