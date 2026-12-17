import { memo, useEffect, useRef } from 'react';
import type { AppTheme, Team } from '../types';
import { getTeamCoverageMetrics } from '../utils/teamHelpers';

interface TeamSwitcherBarProps {
  teams: Team[];
  activeTeamId: string;
  selectTeam: (teamId: string) => void;
  sessionLoggedTeamIds: Set<string>;
  isDarkMode: boolean;
  theme: AppTheme;
}

function getTeamStatusDotClass(team: Team, isLogged: boolean, isDarkMode: boolean): string {
  const m = getTeamCoverageMetrics(team);
  if (isLogged) {
    return isDarkMode ? 'bg-emerald-400' : 'bg-emerald-500';
  }
  if (m.isShortPlayers) {
    return isDarkMode ? 'bg-rose-400' : 'bg-rose-500';
  }
  if (m.pendingCount > 0 || m.isSplitHourPlayable) {
    return 'bg-amber-400';
  }
  if (m.isPlayable && m.totalMatches > 0 && m.filledMatches === m.totalMatches) {
    return isDarkMode ? 'bg-emerald-400' : 'bg-emerald-500';
  }
  return isDarkMode ? 'bg-slate-500' : 'bg-slate-400';
}

export const TeamSwitcherBar = memo(function TeamSwitcherBar({
  teams,
  activeTeamId,
  selectTeam,
  sessionLoggedTeamIds,
  isDarkMode,
  theme
}: TeamSwitcherBarProps) {
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const activeEl = tabRefs.current[activeTeamId];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [activeTeamId]);

  if (teams.length <= 1) return null;

  return (
    <div
      role="group"
      aria-label="Switch team"
      className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 py-0.5"
    >
      {teams.map((team) => {
        const isActive = team.id === activeTeamId;
        const dotClass = getTeamStatusDotClass(team, sessionLoggedTeamIds.has(team.id), isDarkMode);
        return (
          <button
            key={team.id}
            ref={(el) => {
              tabRefs.current[team.id] = el;
            }}
            type="button"
            onClick={() => selectTeam(team.id)}
            aria-current={isActive ? 'true' : undefined}
            className={`shrink-0 min-h-[40px] sm:min-h-[36px] px-3 rounded-lg inline-flex items-center gap-1.5 text-xs whitespace-nowrap transition active:scale-[0.98] ${
              isActive
                ? isDarkMode
                  ? 'bg-surface-dark-elevated text-white font-black ring-1 ring-slate-700/80'
                  : 'bg-brand-navy text-white font-black shadow-2xs'
                : isDarkMode
                  ? 'bg-surface-dark text-slate-300 hover:text-white border border-slate-800 font-semibold'
                  : 'bg-white text-slate-700 hover:text-slate-900 border border-slate-200/90 font-semibold'
            }`}
          >
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${isActive ? '' : dotClass}`}
              style={isActive ? { backgroundColor: theme.accent400 } : undefined}
            />
            <span>{team.name}</span>
          </button>
        );
      })}
    </div>
  );
});
