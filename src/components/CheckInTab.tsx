import { useRef } from 'react';
import type { TouchEvent as ReactTouchEvent } from 'react';
import type {
  AppTheme,
  CheckInSubTab,
  CheckInTextMode,
  MatchInfo,
  PlayerStatus,
  RsvpPoll,
  ScheduledMatch,
  SettingsTab,
  Team,
  TemplateKey,
  UiStyles
} from '../types';
import { Check } from './Icons';
import { CheckInDetailsSection } from './checkin/CheckInDetailsSection';
import { CheckInMessagesSection } from './checkin/CheckInMessagesSection';
import { CheckInPlayersSection } from './checkin/CheckInPlayersSection';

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
  onLockDetails: () => void;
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
  onPrepareRsvpSend: () => void;
  onPreviewRsvp: () => void;
  getPlayerRsvpUrl: (playerIdOrIds: string | string[]) => string;
  guestRsvpUrl?: string;
  onAddScheduledMatches: (matches: ScheduledMatch[]) => void;
  onUpdateScheduledMatch: (matchId: string, patch: Partial<ScheduledMatch>) => void;
  onRemoveScheduledMatch: (matchId: string) => void;
  onLoadScheduledMatch: (matchId: string) => void;
  onOpenJttGuide?: () => void;
  isWorkspaceOwner?: boolean;
  showToast?: (msg: string) => void;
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
  inCount,
  pendingCount,
  outCount,
  activeCheckInMessage,
  activeCheckInTemplate,
  updateMatchInfo,
  updateMatchDate,
  isDetailsLocked,
  onToggleDetailsLock,
  onLockDetails,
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
  onPrepareRsvpSend,
  onPreviewRsvp,
  getPlayerRsvpUrl,
  guestRsvpUrl,
  onAddScheduledMatches,
  onUpdateScheduledMatch,
  onRemoveScheduledMatch,
  onLoadScheduledMatch,
  onOpenJttGuide,
  isWorkspaceOwner = true,
  showToast,
  isDarkMode,
  theme,
  ui
}: CheckInTabProps) {
  const { cardSurface } = ui;

  const isPlayersComplete = activeTeam.players.length > 0 && pendingCount === 0;
  const subTabs: Array<{ id: CheckInSubTab; label: string; isComplete: boolean }> = [
    { id: 'details', label: 'Details', isComplete: isDetailsLocked },
    { id: 'messages', label: 'Messages', isComplete: false },
    { id: 'players', label: 'Players', isComplete: isPlayersComplete }
  ];

  const inPlayers = activeTeam.players.filter((p) => p.status === 'in');
  const pendingPlayers = activeTeam.players.filter((p) => p.status === 'pending');
  const outPlayers = activeTeam.players.filter((p) => p.status === 'out');

  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const handleTabSwipeStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        '[data-swipe-ignore="true"], input, textarea, select, [contenteditable="true"], .overflow-x-auto'
      )
    ) {
      swipeStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    swipeStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTabSwipeEnd = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || e.changedTouches.length === 0) return;
    if (typeof window !== 'undefined' && window.getSelection()?.toString()) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.time;
    if (dt > 750 || Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.4) return;

    const currentIdx = subTabs.findIndex((tab) => tab.id === checkInSubTab);
    if (currentIdx === -1) return;
    if (dx < 0 && currentIdx < subTabs.length - 1) {
      setCheckInSubTab(subTabs[currentIdx + 1].id);
    } else if (dx > 0 && currentIdx > 0) {
      setCheckInSubTab(subTabs[currentIdx - 1].id);
    }
  };

  return (
    <div
      onTouchStart={handleTabSwipeStart}
      onTouchEnd={handleTabSwipeEnd}
      onTouchCancel={() => {
        swipeStartRef.current = null;
      }}
      className="lg:flex-1 flex flex-col gap-3.5 md:gap-4 phone-landscape:gap-2.5 lg:gap-0 min-h-0"
    >
      {/* MOBILE & TABLET PORTRAIT SUB-TAB BAR (< lg) */}
      <div
        role="tablist"
        aria-label="Check-in sections"
        className={`lg:hidden shrink-0 w-full grid grid-cols-3 p-1 phone-landscape:p-0.5 rounded-2xl phone-landscape:rounded-xl border shadow-sm gap-1 ${cardSurface}`}
      >
        {subTabs.map(({ id, label, isComplete }) => {
          const active = checkInSubTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCheckInSubTab(id)}
              className="min-h-[44px] phone-landscape:min-h-[34px] py-2 phone-landscape:py-1 px-1.5 rounded-xl phone-landscape:rounded-lg text-sm phone-landscape:text-xs transition font-bold inline-flex items-center justify-center gap-1 min-w-0"
              style={
                active
                  ? isDarkMode
                    ? { backgroundColor: theme.accent400, color: theme.accentText }
                    : { backgroundColor: theme.dark900, color: theme.accent400 }
                  : { color: isDarkMode ? '#94A3B8' : '#475569' }
              }
            >
              <span className="truncate">{label}</span>
              {isComplete && (
                <Check
                  aria-hidden="true"
                  className={`w-3.5 h-3.5 shrink-0 ${
                    active
                      ? 'opacity-90'
                      : isDarkMode
                        ? 'text-emerald-400'
                        : 'text-emerald-600'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* DESKTOP TOP UNDERLINE SUB-NAV BAR (lg+) */}
      <div
        className={`hidden lg:flex shrink-0 items-center justify-between gap-4 px-6 xl:px-8 border-b ${
          isDarkMode
            ? 'bg-surface-dark border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div role="tablist" aria-label="Check-in sections" className="flex items-center gap-6">
          {subTabs.map(({ id, label, isComplete }) => {
            const active = checkInSubTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCheckInSubTab(id)}
                className={`relative py-4 text-sm whitespace-nowrap transition inline-flex items-center gap-1.5 ${
                  active
                    ? isDarkMode
                      ? 'font-black text-white'
                      : 'font-black text-brand-navy'
                    : isDarkMode
                      ? 'font-semibold text-slate-400 hover:text-white'
                      : 'font-semibold text-slate-500 hover:text-slate-900'
                }`}
              >
                <span>{label}</span>
                {isComplete && (
                  <Check
                    aria-hidden="true"
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isDarkMode ? 'text-emerald-400' : 'text-emerald-600'
                    }`}
                  />
                )}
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
          <span className={`shrink-0 ${isDarkMode ? 'text-white/25' : 'text-slate-300'}`} aria-hidden="true">·</span>
          <span className={`whitespace-nowrap shrink-0 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>{inCount} IN</span>
          <span className={`shrink-0 ${isDarkMode ? 'text-white/25' : 'text-slate-300'}`} aria-hidden="true">·</span>
          <span className={`whitespace-nowrap shrink-0 ${isDarkMode ? 'text-amber-300' : 'text-amber-700'}`}>{pendingCount} ?</span>
          <span className={`shrink-0 ${isDarkMode ? 'text-white/25' : 'text-slate-300'}`} aria-hidden="true">·</span>
          <span className={`whitespace-nowrap shrink-0 ${isDarkMode ? 'text-rose-400' : 'text-rose-600'}`}>{outCount} OUT</span>
        </div>
      </div>

      {/* SUB-TAB 1: DETAILS */}
      {checkInSubTab === 'details' && (
        <CheckInDetailsSection
          activeTeam={activeTeam}
          teamCount={teamCount}
          inCount={inCount}
          pendingCount={pendingCount}
          outCount={outCount}
          setCheckInSubTab={setCheckInSubTab}
          updateMatchInfo={updateMatchInfo}
          updateMatchDate={updateMatchDate}
          isDetailsLocked={isDetailsLocked}
          onToggleDetailsLock={onToggleDetailsLock}
          onAddScheduledMatches={onAddScheduledMatches}
          onUpdateScheduledMatch={onUpdateScheduledMatch}
          onRemoveScheduledMatch={onRemoveScheduledMatch}
          onLoadScheduledMatch={onLoadScheduledMatch}
          onOpenJttGuide={onOpenJttGuide}
          isWorkspaceOwner={isWorkspaceOwner}
          showToast={showToast}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}

      {/* SUB-TAB 2: MESSAGES */}
      {checkInSubTab === 'messages' && (
        <CheckInMessagesSection
          activeTeam={activeTeam}
          checkInTextMode={checkInTextMode}
          setCheckInTextMode={setCheckInTextMode}
          setCheckInSubTab={setCheckInSubTab}
          pendingCount={pendingCount}
          activeCheckInMessage={activeCheckInMessage}
          activeCheckInTemplate={activeCheckInTemplate}
          isDetailsLocked={isDetailsLocked}
          onLockDetails={onLockDetails}
          copyPlainText={copyPlainText}
          setSettingsTemplateTab={setSettingsTemplateTab}
          openSettingsModal={openSettingsModal}
          isCloudSignedIn={isCloudSignedIn}
          activeRsvpPoll={activeRsvpPoll}
          rsvpResponseCount={rsvpResponseCount}
          isRsvpBusy={isRsvpBusy}
          onCreateRsvpLink={onCreateRsvpLink}
          onToggleRsvpOpen={onToggleRsvpOpen}
          onPrepareRsvpSend={onPrepareRsvpSend}
          onPreviewRsvp={onPreviewRsvp}
          getPlayerRsvpUrl={getPlayerRsvpUrl}
          guestRsvpUrl={guestRsvpUrl}
          isWorkspaceOwner={isWorkspaceOwner}
          showToast={showToast}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}

      {/* SUB-TAB 3: PLAYERS */}
      {checkInSubTab === 'players' && (
        <CheckInPlayersSection
          activeTeam={activeTeam}
          inCount={inCount}
          pendingCount={pendingCount}
          outCount={outCount}
          inPlayers={inPlayers}
          pendingPlayers={pendingPlayers}
          outPlayers={outPlayers}
          setPlayerStatus={setPlayerStatus}
          onClearPlayerWindow={onClearPlayerWindow}
          onClearPlayerNote={onClearPlayerNote}
          markAllStatus={markAllStatus}
          setCheckInTextMode={setCheckInTextMode}
          setCheckInSubTab={setCheckInSubTab}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}
    </div>
  );
}
