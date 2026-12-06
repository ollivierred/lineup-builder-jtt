import { useEffect, useRef } from 'react';
import type { AppTheme, Team } from '../types';
import { getTeamCoverageMetrics } from '../utils/teamHelpers';

interface TeamSwitcherBarProps {
  teams: Team[];
  activeTeamId: string;
  selectTeam: (teamId: string) => void;
  sessionLoggedTeamIds: Set<string>;
  isDarkMode: boolean;
  theme: AppTheme;
  variant?: 'header' | 'landscape';
}

function getTeamStatusSummary(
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

export function TeamSwitcherBar({
  teams,
  activeTeamId,
  selectTeam,
  sessionLoggedTeamIds,
  isDarkMode,
  theme,
  variant = 'header'
}: TeamSwitcherBarProps) {
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const activeEl = tabRefs.current[activeTeamId];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [activeTeamId]);

  if (teams.length <= 1) return null;

  if (variant === 'landscape') {
    return (
      <div
        role="group"
        aria-label="Switch team"
        className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0 py-0.5"
      >
        {teams.map((team) => {
          const isActive = team.id === activeTeamId;
          const status = getTeamStatusSummary(team, sessionLoggedTeamIds.has(team.id), isDarkMode);
          return (
            <button
              key={team.id}
              ref={(el) => {
                tabRefs.current[team.id] = el;
              }}
              type="button"
              onClick={() => selectTeam(team.id)}
              aria-current={isActive ? 'true' : undefined}
              className={`shrink-0 h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs whitespace-nowrap transition active:scale-[0.98] ${
                isActive
                  ? isDarkMode
                    ? 'bg-[#132238] text-white font-black ring-1 ring-slate-700/80'
                    : 'bg-[#0B192C] text-white font-black shadow-2xs'
                  : isDarkMode
                    ? 'bg-[#0F1B2E] text-slate-400 hover:text-slate-200 border border-slate-800 font-semibold'
                    : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200/90 font-semibold'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${isActive ? '' : status.dotClass}`}
                style={isActive ? { backgroundColor: theme.accent400 } : undefined}
              />
              <span>{team.name}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className={`border-b transition-colors ${
        isDarkMode
          ? 'bg-[#0F1B2E] border-slate-800/90'
          : 'bg-white border-slate-200/90'
      }`}
    >
      <div
        role="group"
        aria-label="Switch team"
        className="max-w-lg md:max-w-3xl mx-auto px-2.5 md:px-6 h-11 flex items-stretch gap-1 overflow-x-auto no-scrollbar"
      >
        {teams.map((team) => {
          const isActive = team.id === activeTeamId;
          const status = getTeamStatusSummary(team, sessionLoggedTeamIds.has(team.id), isDarkMode);
          return (
            <button
              key={team.id}
              ref={(el) => {
                tabRefs.current[team.id] = el;
              }}
              type="button"
              onClick={() => selectTeam(team.id)}
              aria-current={isActive ? 'true' : undefined}
              className={`relative shrink-0 px-3 md:px-3.5 flex items-center gap-2 text-xs sm:text-[13px] whitespace-nowrap transition-colors ${
                isActive
                  ? isDarkMode
                    ? 'text-white font-black'
                    : 'text-slate-950 font-black'
                  : isDarkMode
                    ? 'text-slate-400 hover:text-slate-200 font-semibold'
                    : 'text-slate-500 hover:text-slate-800 font-semibold'
              }`}
            >
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dotClass}`} />
              <span>{team.name}</span>
              <span className={`hidden md:inline text-[11px] font-extrabold tabular-nums ${status.textClass}`}>
                {status.label}
              </span>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-2 h-[2.5px] rounded-t-full"
                  style={{ backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
