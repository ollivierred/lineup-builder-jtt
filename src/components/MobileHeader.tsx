import React, { useEffect } from 'react';
import type { AppTheme, MatchplayPreset, SettingsTab, Team } from '../types';
import { getTeamCoverageMetrics, isTeamInOffseason } from '../utils/teamHelpers';
import { Bell, Check, ChevronDown, Settings, TennisBall, X } from './Icons';

export interface MobileHeaderProps {
  teams: Team[];
  activeTeam: Team;
  practiceSession?: Team;
  matchplayPreset?: MatchplayPreset;
  isPracticeMode: boolean;
  canManageAdmin: boolean;
  isMatchDayPreview: boolean;
  isMobileTeamMenuOpen: boolean;
  setIsMobileTeamMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  effectiveLoggedTeamIds: Set<string>;
  hasUnreadNotificationDot: boolean;
  totalNotificationCount: number;
  selectTeam: (teamId: string) => void;
  togglePracticeMode: (enable: boolean) => void;
  exitMatchDayMode: () => void;
  openNotificationsModal: () => void;
  openSettingsModal: (tab?: SettingsTab) => void;
  isDarkMode: boolean;
  theme: AppTheme;
}

export const MobileHeader = React.memo(function MobileHeader({
  teams,
  activeTeam,
  practiceSession,
  matchplayPreset,
  isPracticeMode,
  canManageAdmin,
  isMatchDayPreview,
  isMobileTeamMenuOpen,
  setIsMobileTeamMenuOpen,
  effectiveLoggedTeamIds,
  hasUnreadNotificationDot,
  totalNotificationCount,
  selectTeam,
  togglePracticeMode,
  exitMatchDayMode,
  openNotificationsModal,
  openSettingsModal,
  isDarkMode,
  theme
}: MobileHeaderProps) {
  const canOpenSwitcher = canManageAdmin || (!isPracticeMode && teams.length > 1);

  useEffect(() => {
    if (!isMobileTeamMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMobileTeamMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobileTeamMenuOpen, setIsMobileTeamMenuOpen]);

  return (
    <header className="lg:hidden phone-landscape:hidden sticky top-0 z-40">
      {isMobileTeamMenuOpen && canOpenSwitcher && (
        <div
          aria-hidden="true"
          onClick={() => setIsMobileTeamMenuOpen(false)}
          className="fixed inset-0 bg-slate-950/30 backdrop-blur-[1.5px] z-30"
        />
      )}
      <div
        className={`relative z-40 border-b backdrop-blur-md pt-[env(safe-area-inset-top)] transition-colors ${
          isDarkMode
            ? 'bg-brand-navy/95 border-slate-800/90 text-white'
            : 'bg-white/95 border-slate-200/80 text-slate-900'
        }`}
      >
        <div className="max-w-lg md:max-w-3xl lg:max-w-6xl mx-auto px-3.5 md:px-6 h-14 flex items-center justify-between gap-2.5">
          <div className="flex-1 min-w-0 flex items-center gap-2">
            {canOpenSwitcher ? (
              <button
                type="button"
                onClick={() => setIsMobileTeamMenuOpen((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={isMobileTeamMenuOpen}
                aria-label={
                  isPracticeMode
                    ? 'Matchplay — switch workspace or team'
                    : `${teams.length > 0 ? activeTeam.name : 'JTT'} — switch workspace or team`
                }
                className={`min-h-[44px] -ml-1 pl-1 pr-2.5 py-1 rounded-full flex items-center gap-2 min-w-0 max-w-full transition active:scale-[0.98] ${
                  isMobileTeamMenuOpen
                    ? isDarkMode
                      ? 'bg-white/12'
                      : 'bg-slate-100'
                    : isDarkMode
                      ? 'hover:bg-white/8'
                      : 'hover:bg-slate-100/80'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-2xs"
                  style={{ backgroundColor: theme.dark900, color: theme.accent400 }}
                >
                  <TennisBall className="w-[18px] h-[18px]" />
                </span>
                {isPracticeMode && (
                  <span
                    aria-hidden="true"
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isDarkMode ? 'bg-teal-400' : 'bg-teal-600'
                    }`}
                  />
                )}
                <span className="text-[15px] font-extrabold tracking-tight truncate">
                  {isPracticeMode ? 'Matchplay' : teams.length > 0 ? activeTeam.name : 'JTT'}
                </span>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 transition-transform ${
                    isDarkMode ? 'text-slate-300' : 'text-slate-600'
                  } ${isMobileTeamMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-2xs"
                  style={{ backgroundColor: theme.dark900, color: theme.accent400 }}
                >
                  <TennisBall className="w-[18px] h-[18px]" />
                </span>
                {isPracticeMode && (
                  <span
                    aria-hidden="true"
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isDarkMode ? 'bg-teal-400' : 'bg-teal-600'
                    }`}
                  />
                )}
                <span className="text-[15px] font-extrabold tracking-tight truncate">
                  {isPracticeMode ? 'Matchplay' : activeTeam.name}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isMatchDayPreview && (
              <button
                type="button"
                onClick={exitMatchDayMode}
                aria-label="Match-Day Mode preview is active. Tap to return to Head Coach view."
                className={`min-h-[44px] px-3 py-1 rounded-full border text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition active:scale-95 ${
                  isDarkMode
                    ? 'bg-brand-lime/15 hover:bg-brand-lime/25 border-brand-lime/35 text-brand-lime'
                    : 'bg-lime-100 hover:bg-lime-200/80 border-lime-300 text-brand-navy'
                }`}
              >
                <span>Match-Day</span>
                <X className="w-3.5 h-3.5 shrink-0 opacity-75" />
              </button>
            )}
            <button
              type="button"
              onClick={openNotificationsModal}
              aria-label={
                totalNotificationCount > 0
                  ? `Notifications (${totalNotificationCount} active)`
                  : 'Notifications'
              }
              className={`relative w-11 h-11 rounded-full border flex items-center justify-center transition active:scale-95 ${
                isDarkMode
                  ? 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                  : 'bg-white hover:bg-slate-50 border-slate-200/90 text-slate-700 shadow-2xs'
              }`}
            >
              <Bell className="w-[19px] h-[19px]" />
              {hasUnreadNotificationDot && (
                <span
                  aria-hidden="true"
                  className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-brand-navy"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => openSettingsModal('hub')}
              aria-label="Settings"
              className={`w-11 h-11 rounded-full border flex items-center justify-center transition active:scale-95 ${
                isDarkMode
                  ? 'bg-white/10 hover:bg-white/15 border-white/15'
                  : 'bg-brand-navy hover:bg-brand-navy-hover border-brand-navy shadow-2xs'
              }`}
              style={{ color: theme.accent400 }}
            >
              <Settings className="w-[19px] h-[19px]" />
            </button>
          </div>
        </div>

        {isMobileTeamMenuOpen && canOpenSwitcher && (
          <div className="max-w-lg md:max-w-3xl mx-auto px-3.5 md:px-6 pb-3 pt-1">
            <div
              role="menu"
              aria-label="Switch workspace or team"
              className={`rounded-2xl border shadow-xl p-1.5 space-y-1 max-h-[60vh] overflow-y-auto ${
                isDarkMode
                  ? 'bg-surface-dark border-slate-700/80 text-white'
                  : 'bg-white border-slate-200/90 text-slate-900'
              }`}
            >
              {canManageAdmin && (
                <div
                  className={`px-3 pt-1 pb-0.5 text-xs font-extrabold uppercase tracking-[0.12em] ${
                    isDarkMode ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  JTT Teams
                </div>
              )}

              {teams.length > 0 ? (
                teams.map((team) => {
                  const isActive = !isPracticeMode && team.id === activeTeam.id;
                  const tm = getTeamCoverageMetrics(team);
                  const isOff = isTeamInOffseason(team);
                  const isLogged = !isOff && effectiveLoggedTeamIds.has(team.id);
                  const statusLabel = isOff
                    ? 'Off-Season'
                    : isLogged
                      ? 'Logged'
                      : tm.isShortPlayers
                        ? `Short ${Math.max(1, tm.playableMinPlayers - tm.inCount)}`
                        : tm.pendingCount > 0
                          ? `${tm.pendingCount} ?`
                          : tm.isPlayable && tm.totalMatches > 0 && tm.filledMatches === tm.totalMatches
                            ? 'Ready'
                            : `${tm.filledMatches}/${tm.totalMatches}`;
                  const statusClass = isOff
                    ? isDarkMode
                      ? 'text-sky-300'
                      : 'text-sky-700'
                    : isLogged
                      ? isDarkMode
                        ? 'text-emerald-400'
                        : 'text-emerald-700'
                      : tm.isShortPlayers
                        ? isDarkMode
                          ? 'text-rose-400'
                          : 'text-rose-600'
                        : tm.pendingCount > 0
                          ? isDarkMode
                            ? 'text-amber-300'
                            : 'text-amber-700'
                          : tm.isPlayable && tm.totalMatches > 0 && tm.filledMatches === tm.totalMatches
                            ? isDarkMode
                              ? 'text-emerald-400'
                              : 'text-emerald-700'
                            : isDarkMode
                              ? 'text-slate-400'
                              : 'text-slate-600';
                  const dateMeta = team.matchInfo.date?.trim();
                  const subtitle = isOff
                    ? `Off-Season · ${team.players.length} players`
                    : dateMeta
                      ? `${dateMeta} · ${tm.inCount} IN`
                      : `${tm.inCount} IN`;

                  return (
                    <button
                      key={team.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isActive}
                      onClick={() => {
                        if (isPracticeMode) togglePracticeMode(false);
                        selectTeam(team.id);
                        setIsMobileTeamMenuOpen(false);
                      }}
                      className={`w-full min-h-[48px] px-3 py-2 rounded-xl flex items-center gap-3 text-left transition active:scale-[0.99] ${
                        isActive
                          ? isDarkMode
                            ? 'bg-surface-dark-active ring-1 ring-slate-700/80'
                            : 'bg-slate-100/90 ring-1 ring-slate-200/90'
                          : isDarkMode
                            ? 'hover:bg-white/5'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-extrabold tracking-tight truncate">
                          {team.name}
                        </div>
                        <div
                          className={`text-xs font-semibold truncate tabular-nums mt-0.5 ${
                            isDarkMode ? 'text-slate-400' : 'text-slate-600'
                          }`}
                        >
                          {subtitle}
                        </div>
                      </div>
                      <div className="shrink-0 flex items-center gap-2">
                        <span className={`text-xs font-extrabold tabular-nums ${statusClass}`}>
                          {statusLabel}
                        </span>
                        {isActive && (
                          <Check
                            className="w-4 h-4 shrink-0"
                            style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                          />
                        )}
                      </div>
                    </button>
                  );
                })
              ) : (
                canManageAdmin && (
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={!isPracticeMode}
                    onClick={() => {
                      if (isPracticeMode) togglePracticeMode(false);
                      setIsMobileTeamMenuOpen(false);
                    }}
                    className={`w-full min-h-[48px] px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition active:scale-[0.99] ${
                      !isPracticeMode
                        ? isDarkMode
                          ? 'bg-surface-dark-active ring-1 ring-slate-700/80'
                          : 'bg-slate-100/90 ring-1 ring-slate-200/90'
                        : isDarkMode
                          ? 'hover:bg-white/5'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold tracking-tight">JTT Home</div>
                      <div
                        className={`text-xs font-semibold truncate mt-0.5 ${
                          isDarkMode ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        No active season teams
                      </div>
                    </div>
                    {!isPracticeMode && (
                      <Check
                        className="w-4 h-4 shrink-0"
                        style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                      />
                    )}
                  </button>
                )
              )}

              {canManageAdmin && (
                <>
                  <div
                    className={`my-1 border-t ${
                      isDarkMode ? 'border-slate-800' : 'border-slate-200/80'
                    }`}
                  />
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={isPracticeMode}
                    onClick={() => {
                      if (!isPracticeMode) togglePracticeMode(true);
                      setIsMobileTeamMenuOpen(false);
                    }}
                    className={`w-full min-h-[48px] px-3 py-2 rounded-xl flex items-center gap-3 text-left transition active:scale-[0.99] ${
                      isPracticeMode
                        ? isDarkMode
                          ? 'bg-teal-500/12 ring-1 ring-teal-400/35'
                          : 'bg-teal-50 ring-1 ring-teal-200'
                        : isDarkMode
                          ? 'hover:bg-white/5'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isDarkMode ? 'bg-teal-400' : 'bg-teal-600'
                      }`}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-extrabold tracking-tight truncate">
                        Matchplay
                      </div>
                      <div
                        className={`text-xs font-semibold truncate tabular-nums mt-0.5 ${
                          isDarkMode ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {[
                          practiceSession?.matchInfo?.opponent?.trim() ||
                            matchplayPreset?.sessionLabel?.trim() ||
                            'Club Matchplay',
                          practiceSession?.matchInfo?.date?.trim()
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    {isPracticeMode && (
                      <Check
                        className={`w-4 h-4 shrink-0 ${
                          isDarkMode ? 'text-teal-300' : 'text-teal-700'
                        }`}
                      />
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
});
