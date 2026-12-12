import { useEffect, useRef, useState } from 'react';
import type { TouchEvent } from 'react';
import type { AppTheme, StepId, Team, UiStyles } from '../types';
import { getTeamCoverageMetrics } from '../utils/teamHelpers';
import { ArrowLeftRight, Check, Home, LayoutGrid, Send, TennisBall, Users, X } from './Icons';

interface BottomDockProps {
  currentStep: StepId;
  navigateStep: (step: StepId) => void;
  teams: Team[];
  activeTeam: Team;
  selectTeam: (teamId: string) => void;
  sessionLoggedTeamIds: Set<string>;
  isWorkspaceOwner?: boolean;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

function getTeamQuickStatus(
  team: Team,
  isLogged: boolean,
  isDarkMode: boolean
): { dotClass: string; label: string; textClass: string } {
  const m = getTeamCoverageMetrics(team);
  if (isLogged) {
    return {
      dotClass: isDarkMode ? 'bg-emerald-400' : 'bg-emerald-500',
      label: 'Logged',
      textClass: isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
    };
  }
  if (m.isShortPlayers) {
    return {
      dotClass: isDarkMode ? 'bg-rose-400' : 'bg-rose-500',
      label: `Short ${Math.max(1, m.playableMinPlayers - m.inCount)}`,
      textClass: isDarkMode ? 'text-rose-400' : 'text-rose-600'
    };
  }
  if (m.pendingCount > 0) {
    return {
      dotClass: 'bg-amber-400',
      label: `${m.pendingCount} ?`,
      textClass: isDarkMode ? 'text-amber-300' : 'text-amber-700'
    };
  }
  if (m.isSplitHourPlayable) {
    return {
      dotClass: 'bg-amber-400',
      label: 'Split Hr',
      textClass: isDarkMode ? 'text-amber-300' : 'text-amber-700'
    };
  }
  if (m.isPlayable && m.totalMatches > 0 && m.filledMatches === m.totalMatches) {
    return {
      dotClass: isDarkMode ? 'bg-emerald-400' : 'bg-emerald-500',
      label: 'Ready',
      textClass: isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
    };
  }
  return {
    dotClass: isDarkMode ? 'bg-slate-500' : 'bg-slate-400',
    label: `${m.filledMatches}/${m.totalMatches}`,
    textClass: isDarkMode ? 'text-slate-400' : 'text-slate-500'
  };
}

export function BottomDock({
  currentStep,
  navigateStep,
  teams,
  activeTeam,
  selectTeam,
  sessionLoggedTeamIds,
  isWorkspaceOwner = true,
  isDarkMode,
  theme,
  ui
}: BottomDockProps) {
  const { subtleText } = ui;
  const [isTeamMenuOpen, setIsTeamMenuOpen] = useState(false);

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipeHandledRef = useRef(false);
  const suppressClickRef = useRef(false);

  const showTeamSwitcher = currentStep !== 0 && teams.length > 1;
  const activeIndex = Math.max(
    0,
    teams.findIndex((team) => team.id === activeTeam.id)
  );

  useEffect(() => {
    setIsTeamMenuOpen(false);
  }, [currentStep, activeTeam.id]);

  useEffect(() => {
    if (!isTeamMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsTeamMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTeamMenuOpen]);

  const cycleTeam = (delta: 1 | -1) => {
    if (teams.length <= 1) return;
    const nextIndex = (activeIndex + delta + teams.length) % teams.length;
    selectTeam(teams[nextIndex].id);
  };

  const handleSwitcherTouchStart = (event: TouchEvent<HTMLButtonElement>) => {
    if (event.touches.length !== 1) return;
    swipeStartRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY
    };
    swipeHandledRef.current = false;
  };

  const handleSwitcherTouchMove = (event: TouchEvent<HTMLButtonElement>) => {
    if (!swipeStartRef.current || swipeHandledRef.current || event.touches.length !== 1) return;
    const dx = event.touches[0].clientX - swipeStartRef.current.x;
    const dy = event.touches[0].clientY - swipeStartRef.current.y;

    if (Math.abs(dx) >= 28 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swipeHandledRef.current = true;
      suppressClickRef.current = true;
      setIsTeamMenuOpen(false);
      cycleTeam(dx < 0 ? 1 : -1);
    }
  };

  const handleSwitcherTouchEnd = () => {
    swipeStartRef.current = null;
    swipeHandledRef.current = false;
  };

  const handleSwitcherClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setIsTeamMenuOpen((prev) => !prev);
  };

  const allNavItems: Array<{ id: StepId; label: string; Icon: typeof Home }> = [
    { id: 0, label: 'Home', Icon: Home },
    { id: 1, label: 'Check-In', Icon: Users },
    { id: 2, label: 'Lineup', Icon: LayoutGrid },
    { id: 3, label: 'Matchday', Icon: Send }
  ];
  const navItems = isWorkspaceOwner ? allNavItems : allNavItems.filter((item) => item.id !== 1);

  return (
    <nav
      aria-label="Main navigation"
      className="lg:hidden phone-landscape:hidden fixed bottom-0 inset-x-0 z-40 pointer-events-none px-3.5 md:px-6 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-2"
    >
      {isTeamMenuOpen && showTeamSwitcher && (
        <div
          aria-hidden="true"
          onClick={() => setIsTeamMenuOpen(false)}
          className="fixed inset-0 bg-slate-950/25 backdrop-blur-[1.5px] pointer-events-auto"
        />
      )}

      <div className="relative z-10 max-w-md md:max-w-xl mx-auto flex items-center gap-2.5">
        {isTeamMenuOpen && showTeamSwitcher && (
          <div
            role="menu"
            aria-label="Switch team"
            className={`pointer-events-auto absolute bottom-full mb-3 inset-x-0 sm:left-auto sm:right-0 sm:w-80 rounded-3xl border shadow-[0_20px_50px_-12px_rgba(11,25,44,0.35)] overflow-hidden ${
              isDarkMode
                ? 'bg-[#0F1B2E]/98 border-slate-700/80 text-white'
                : 'bg-white/98 border-slate-200/90 text-slate-900'
            }`}
          >
            <div
              className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${
                isDarkMode ? 'border-slate-800/90' : 'border-slate-100'
              }`}
            >
              <span
                className={`text-[11px] font-extrabold uppercase tracking-[0.09em] ${
                  isDarkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Switch Team
              </span>
              <span
                className={`text-[11px] font-semibold ${
                  isDarkMode ? 'text-slate-500' : 'text-slate-400'
                }`}
              >
                Swipe button to cycle
              </span>
            </div>

            <div className="p-2 space-y-1 max-h-[55vh] overflow-y-auto">
              {teams.map((team) => {
                const isActive = team.id === activeTeam.id;
                const metrics = getTeamCoverageMetrics(team);
                const status = getTeamQuickStatus(
                  team,
                  sessionLoggedTeamIds.has(team.id),
                  isDarkMode
                );
                const dateMeta = team.matchInfo.date?.trim();
                const subtitle = dateMeta
                  ? `${dateMeta} · ${metrics.inCount} IN`
                  : `${metrics.inCount} IN`;

                return (
                  <button
                    key={team.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isActive}
                    onClick={() => {
                      selectTeam(team.id);
                      setIsTeamMenuOpen(false);
                    }}
                    className={`w-full min-h-[54px] px-3 py-2.5 rounded-2xl flex items-center gap-3 text-left transition active:scale-[0.99] ${
                      isActive
                        ? isDarkMode
                          ? 'bg-[#172740] ring-1 ring-slate-700/80'
                          : 'bg-slate-100/90 ring-1 ring-slate-200/90'
                        : isDarkMode
                          ? 'hover:bg-white/5'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center ${
                        isActive
                          ? ''
                          : isDarkMode
                            ? 'bg-slate-800 text-slate-400'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                      style={
                        isActive
                          ? isDarkMode
                            ? { backgroundColor: theme.accent400, color: theme.accentText }
                            : { backgroundColor: theme.dark900, color: theme.accent400 }
                          : undefined
                      }
                    >
                      <TennisBall className="w-[17px] h-[17px]" />
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-extrabold tracking-tight truncate">
                        {team.name}
                      </div>
                      <div
                        className={`text-[11px] font-semibold truncate tabular-nums mt-0.5 ${
                          isDarkMode ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        {subtitle}
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dotClass}`}
                        />
                        <span className={`text-[11px] font-extrabold tabular-nums ${status.textClass}`}>
                          {status.label}
                        </span>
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
              })}
            </div>
          </div>
        )}

        <div
          className={`pointer-events-auto flex-1 min-w-0 p-1.5 rounded-full border shadow-[0_12px_32px_-8px_rgba(11,25,44,0.22)] backdrop-blur-xl grid ${
            navItems.length === 3 ? 'grid-cols-3' : 'grid-cols-4'
          } gap-1 ${
            isDarkMode
              ? 'bg-[#0F1B2E]/92 border-slate-700/70'
              : 'bg-white/94 border-slate-200/90'
          }`}
        >
          {navItems.map(({ id, label, Icon }) => {
            const active = currentStep === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setIsTeamMenuOpen(false);
                  navigateStep(id);
                }}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[48px] px-1.5 sm:px-2 py-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 transition active:scale-[0.97] ${
                  active
                    ? 'shadow-sm'
                    : isDarkMode
                      ? 'hover:bg-white/5'
                      : 'hover:bg-slate-100/80'
                }`}
                style={
                  active
                    ? isDarkMode
                      ? { backgroundColor: theme.accent400, color: theme.accentText }
                      : { backgroundColor: theme.dark900, color: '#FFFFFF' }
                    : undefined
                }
              >
                <Icon
                  className="w-[18px] h-[18px] shrink-0"
                  style={
                    active
                      ? isDarkMode
                        ? { color: theme.accentText }
                        : { color: theme.accent400 }
                      : { color: isDarkMode ? '#94A3B8' : '#64748B' }
                  }
                />
                <span
                  className={`text-[11px] leading-none whitespace-nowrap ${
                    active ? 'font-extrabold' : `font-semibold ${subtleText}`
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>

        {showTeamSwitcher && (
          <button
            type="button"
            onClick={handleSwitcherClick}
            onTouchStart={handleSwitcherTouchStart}
            onTouchMove={handleSwitcherTouchMove}
            onTouchEnd={handleSwitcherTouchEnd}
            onTouchCancel={handleSwitcherTouchEnd}
            aria-haspopup="menu"
            aria-expanded={isTeamMenuOpen}
            aria-label={`Switch team (${activeIndex + 1} of ${teams.length}: ${activeTeam.name})`}
            className="pointer-events-auto w-[60px] h-[60px] rounded-full shrink-0 border flex flex-col items-center justify-center gap-0.5 shadow-[0_12px_28px_-6px_rgba(11,25,44,0.32)] transition active:scale-95 touch-pan-y select-none"
            style={
              isDarkMode
                ? {
                    backgroundColor: theme.accent400,
                    borderColor: theme.accent400,
                    color: theme.accentText
                  }
                : {
                    backgroundColor: theme.dark900,
                    borderColor: theme.dark900,
                    color: theme.accent400
                  }
            }
          >
            {isTeamMenuOpen ? (
              <X className="w-[22px] h-[22px] shrink-0" />
            ) : (
              <>
                <ArrowLeftRight className="w-[19px] h-[19px] shrink-0" />
                <span
                  className={`text-[10px] font-extrabold leading-none tabular-nums ${
                    isDarkMode ? 'text-[#0B192C]/80' : 'text-white/80'
                  }`}
                >
                  {activeIndex + 1}/{teams.length}
                </span>
              </>
            )}
          </button>
        )}
      </div>
    </nav>
  );
}
