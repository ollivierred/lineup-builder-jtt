import { useEffect, useRef, useState } from 'react';
import type {
  AppTheme,
  CheckInSubTab,
  Court,
  ExportMessageMode,
  ExportSubTab,
  HomeNudge,
  Player,
  SeasonRecord,
  StepId,
  Team,
  UiStyles
} from '../types';
import { getAvailabilityCounts, getPlayerName } from '../utils/teamHelpers';
import { ArrowRight, ChevronDown, MoreHorizontal, RotateCcw } from './Icons';

interface HomeTabProps {
  teams: Team[];
  activeTeam: Team;
  selectTeam: (teamId: string) => void;
  seasonRecord: SeasonRecord;
  inCount: number;
  pendingCount: number;
  outCount: number;
  totalSlots: number;
  filledSlots: number;
  isTeamLogged: boolean;
  sessionLoggedTeamIds: Set<string>;
  doublesCourts: Court[];
  singlesCourts: Court[];
  subs: Player[];
  homeNudge: HomeNudge | null;
  isHomeCourtPeekOpen: boolean;
  setIsHomeCourtPeekOpen: React.Dispatch<React.SetStateAction<boolean>>;
  openResetConfirmModal: () => void;
  logActiveTeamFromScorecard: () => void;
  navigateStep: (step: StepId) => void;
  setCheckInSubTab: (tab: CheckInSubTab) => void;
  setCheckInTextMode: (mode: 'initial' | 'followup') => void;
  setExportSubTab: (tab: ExportSubTab) => void;
  setExportMessageMode: (mode: ExportMessageMode) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

interface TeamDashboardStatus {
  team: Team;
  inCount: number;
  pendingCount: number;
  outCount: number;
  totalSlots: number;
  filledSlots: number;
  minPlayersNeeded: number;
  isShortPlayers: boolean;
  isCovered: boolean;
  isLogged: boolean;
  isReady: boolean;
  badgeText: string;
  badgeClass: string;
  accentBarClass: string;
}

function getTeamDashboardStatus(team: Team, sessionLoggedTeamIds: Set<string>): TeamDashboardStatus {
  const { inCount, pendingCount, outCount } = getAvailabilityCounts(team);
  const totalSlots = team.courts.reduce((sum, c) => sum + c.slots.length, 0);
  const filledSlots = team.courts.reduce((sum, c) => sum + c.slots.filter(Boolean).length, 0);
  const openSlots = Math.max(0, totalSlots - filledSlots);

  const wave1Slots = team.courts
    .filter((c) => c.timeSlot === '1st Hr')
    .reduce((sum, c) => sum + c.slots.length, 0);
  const wave2Slots = team.courts
    .filter((c) => c.timeSlot === '2nd Hr')
    .reduce((sum, c) => sum + c.slots.length, 0);
  const minPlayersNeeded = Math.max(wave1Slots, wave2Slots);

  const isCovered = minPlayersNeeded > 0 && inCount >= minPlayersNeeded;
  const isShortPlayers = minPlayersNeeded > 0 && inCount < minPlayersNeeded && pendingCount === 0;
  const hasDetails = Boolean(
    team.matchInfo.date.trim() && team.matchInfo.opponent.trim() && team.matchInfo.location.trim()
  );
  const checkInDone = team.players.length > 0 && pendingCount === 0;
  const lineupDone = totalSlots > 0 && filledSlots === totalSlots;
  const isLogged = sessionLoggedTeamIds.has(team.id);
  const isReady = isCovered && checkInDone && lineupDone;

  let badgeText = 'Details';
  let badgeClass = 'bg-slate-500/15 text-slate-600 dark:text-slate-300';
  let accentBarClass = 'bg-slate-400';

  if (isLogged) {
    badgeText = 'Logged';
    badgeClass = 'bg-emerald-500 text-white';
    accentBarClass = 'bg-emerald-500';
  } else if (isShortPlayers) {
    const shortBy = minPlayersNeeded - inCount;
    badgeText = `Short ${shortBy}`;
    badgeClass = 'bg-rose-500 text-white';
    accentBarClass = 'bg-rose-500';
  } else if (isReady && hasDetails) {
    badgeText = 'Ready';
    badgeClass = 'bg-emerald-500 text-white';
    accentBarClass = 'bg-emerald-500';
  } else if (pendingCount > 0) {
    badgeText = `${pendingCount} ?`;
    badgeClass = 'bg-amber-400 text-slate-950';
    accentBarClass = 'bg-amber-400';
  } else if (openSlots > 0) {
    badgeText = `${openSlots} Open`;
    badgeClass = 'bg-sky-500/15 text-sky-600 dark:text-sky-300';
    accentBarClass = 'bg-sky-400';
  }

  return {
    team,
    inCount,
    pendingCount,
    outCount,
    totalSlots,
    filledSlots,
    minPlayersNeeded,
    isShortPlayers,
    isCovered,
    isLogged,
    isReady,
    badgeText,
    badgeClass,
    accentBarClass
  };
}

export function HomeTab({
  teams,
  activeTeam,
  selectTeam,
  seasonRecord,
  inCount,
  pendingCount,
  outCount,
  totalSlots,
  filledSlots,
  isTeamLogged,
  sessionLoggedTeamIds,
  doublesCourts,
  singlesCourts,
  subs,
  homeNudge,
  isHomeCourtPeekOpen,
  setIsHomeCourtPeekOpen,
  openResetConfirmModal,
  logActiveTeamFromScorecard,
  navigateStep,
  setCheckInSubTab,
  setCheckInTextMode,
  setExportSubTab,
  setExportMessageMode,
  isDarkMode,
  theme,
  ui
}: HomeTabProps) {
  const [isTeamsMenuOpen, setIsTeamsMenuOpen] = useState(false);
  const teamsMenuRef = useRef<HTMLDivElement | null>(null);
  const m = activeTeam.matchInfo;
  const { cardSurface, subtleText, btnProps } = ui;

  useEffect(() => {
    setIsTeamsMenuOpen(false);
  }, [activeTeam.id]);

  useEffect(() => {
    if (!isTeamsMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (teamsMenuRef.current && !teamsMenuRef.current.contains(e.target as Node)) {
        setIsTeamsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsTeamsMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isTeamsMenuOpen]);

  const teamStatuses = teams.map((t) => getTeamDashboardStatus(t, sessionLoggedTeamIds));
  const activeStatus =
    teamStatuses.find((s) => s.team.id === activeTeam.id) ||
    getTeamDashboardStatus(activeTeam, sessionLoggedTeamIds);

  const readySquadsCount = teamStatuses.filter((s) => s.isReady || s.isLogged).length;
  const scoredMatches = seasonRecord.wins + seasonRecord.losses + seasonRecord.ties;
  const seasonSummary =
    scoredMatches > 0
      ? seasonRecord.ties > 0
        ? `${seasonRecord.wins}-${seasonRecord.losses}-${seasonRecord.ties}`
        : `${seasonRecord.wins}-${seasonRecord.losses}`
      : seasonRecord.total > 0
        ? `${seasonRecord.total} logged`
        : '0-0';

  const coverageSummary = activeStatus.isShortPlayers
    ? `Short ${activeStatus.minPlayersNeeded - inCount} player${activeStatus.minPlayersNeeded - inCount === 1 ? '' : 's'} (need ${activeStatus.minPlayersNeeded} IN)`
    : activeStatus.isCovered
      ? subs.length > 0
        ? `Roster Covered (${inCount} IN · ${subs.length} sub${subs.length === 1 ? '' : 's'})`
        : `Roster Covered (${inCount}/${activeStatus.minPlayersNeeded} needed)`
      : `Need ${Math.max(0, activeStatus.minPlayersNeeded - inCount)} more IN (${pendingCount} pending)`;

  const goCheckInPlayers = () => {
    setCheckInSubTab('players');
    navigateStep(1);
  };

  const goLineupMessages = () => {
    setExportMessageMode('lineup');
    setExportSubTab('messages');
    navigateStep(3);
  };

  const handleNudgeClick = () => {
    if (!homeNudge) return;
    if (homeNudge.logNow) {
      logActiveTeamFromScorecard();
      return;
    }
    if (homeNudge.checkInTab) {
      setCheckInSubTab(homeNudge.checkInTab);
      if (homeNudge.checkInTab === 'messages') setCheckInTextMode('followup');
    }
    navigateStep(homeNudge.step);
  };

  // Determine contextual primary action label & handler (always previews messages before copying)
  const primaryAction = isTeamLogged
    ? {
        text: 'Match logged — ready for next week?',
        cta: 'Reset',
        icon: 'reset' as const,
        isDestructive: false,
        onClick: openResetConfirmModal
      }
    : activeStatus.isShortPlayers
      ? {
          text: `${activeTeam.name} is short ${activeStatus.minPlayersNeeded - inCount} player${
            activeStatus.minPlayersNeeded - inCount === 1 ? '' : 's'
          }`,
          cta: 'Roster',
          icon: 'arrow' as const,
          isDestructive: true,
          onClick: goCheckInPlayers
        }
      : homeNudge
        ? {
            text: homeNudge.text,
            cta: homeNudge.action,
            icon: homeNudge.logNow ? ('none' as const) : ('arrow' as const),
            isDestructive: false,
            onClick: handleNudgeClick
          }
        : {
            text: 'Lineup is full — preview before sending',
            cta: 'Messages',
            icon: 'arrow' as const,
            isDestructive: false,
            onClick: goLineupMessages
          };

  return (
    <div className="space-y-3">
      {/* MY TEAMS CARD WITH VERTICAL LEFT ACCENT INDICATORS */}
      <div className={`rounded-2xl border shadow-sm ${cardSurface}`}>
        <div
          className={`px-3.5 py-2.5 rounded-t-2xl border-b flex items-center justify-between gap-2 ${
            isDarkMode ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200/80 bg-slate-50/90'
          }`}
        >
          <span className={`text-xs font-extrabold uppercase tracking-wider ${subtleText}`}>My Teams</span>
          <div className="flex items-center gap-1.5">
            <span
              className="px-2.5 py-0.5 rounded-full text-[11px] font-black"
              style={{ backgroundColor: theme.dark900, color: theme.accent400 }}
            >
              {readySquadsCount}/{teams.length} Ready
            </span>
            <div ref={teamsMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsTeamsMenuOpen((o) => !o)}
                aria-label="Team dashboard actions"
                aria-haspopup="menu"
                aria-expanded={isTeamsMenuOpen}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition ${
                  isDarkMode
                    ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                }`}
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
              {isTeamsMenuOpen && (
                <div
                  role="menu"
                  className={`absolute right-0 top-8 w-48 rounded-xl border shadow-lg py-1 z-30 ${cardSurface}`}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsTeamsMenuOpen(false);
                      openResetConfirmModal();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-sm font-bold text-rose-500 hover:bg-rose-500/10 flex items-center gap-2 transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Reset for next week…</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="divide-y divide-slate-200/30 rounded-b-2xl overflow-hidden">
          {teamStatuses.map((s) => {
            const isSelected = s.team.id === activeTeam.id;
            return (
              <button
                key={s.team.id}
                type="button"
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => selectTeam(s.team.id)}
                className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition ${
                  isSelected
                    ? isDarkMode
                      ? 'bg-slate-800/80'
                      : 'bg-slate-100/90'
                    : isDarkMode
                      ? 'hover:bg-slate-800/40'
                      : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-stretch gap-2.5 min-w-0 flex-1">
                  <span
                    className={`w-1 rounded-full shrink-0 ${isSelected ? '' : s.accentBarClass}`}
                    style={isSelected ? { backgroundColor: theme.accent400 } : undefined}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-black truncate">{s.team.name}</div>
                    <div className={`text-xs font-semibold truncate ${subtleText}`}>
                      {s.team.matchInfo.date || 'Date TBD'}
                      {s.team.matchInfo.checkInTime ? ` • ${s.team.matchInfo.checkInTime}` : ''} · {s.inCount}/
                      {s.minPlayersNeeded} IN · {s.filledSlots}/{s.totalSlots} spots
                    </div>
                  </div>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black shrink-0 ${s.badgeClass}`}>
                  {s.badgeText}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* NAVY MATCH HERO + ATTACHED SUBS & LAST MATCH STRIP */}
      <div className={`rounded-3xl border shadow-md overflow-hidden ${cardSurface}`}>
        <section className="text-white p-4 space-y-3" style={{ backgroundColor: theme.dark900 }}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-xl font-black tracking-tight text-white leading-tight truncate">
                {activeTeam.name}
              </h2>
              <div className="text-xs font-extrabold uppercase tracking-wide mt-1" style={{ color: theme.accent400 }}>
                {m.date || 'Date TBD'}
                {m.checkInTime ? ` • ${m.checkInTime}` : ''}
              </div>
            </div>
            <span
              className="px-2.5 py-0.5 rounded-full text-xs font-black uppercase tracking-wide shrink-0"
              style={{ backgroundColor: theme.accent400, color: theme.accentText }}
            >
              {m.homeAway || 'Home'}
            </span>
          </div>

          <div className="space-y-0.5">
            <p className="text-sm font-medium text-slate-200 leading-snug">
              vs {m.opponent || 'Opponent TBD'} • {m.location || 'Site TBD'}
            </p>
            <p className="text-xs font-semibold text-slate-400">
              Doubles {m.doublesTime || '—'} • Singles {m.singlesTime || '—'}
            </p>
          </div>

          {/* TRANSLUCENT COVERAGE & LINEUP PANEL */}
          <div className="rounded-2xl bg-white/10 border border-white/10 p-3 space-y-2">
            <div
              className={`text-xs font-extrabold ${
                activeStatus.isShortPlayers
                  ? 'text-rose-300'
                  : activeStatus.isCovered
                    ? 'text-emerald-300'
                    : 'text-amber-300'
              }`}
            >
              {coverageSummary}
            </div>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={goCheckInPlayers}
                aria-label={`Player availability: ${inCount} in, ${pendingCount} pending, ${outCount} out. Open check-in`}
                className="flex items-center gap-1.5 hover:opacity-85 transition"
              >
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-[11px] font-black">
                  {inCount} IN
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-amber-300 text-[11px] font-black">
                  {pendingCount} ?
                </span>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/30 text-rose-300 text-[11px] font-black">
                  {outCount} OUT
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsHomeCourtPeekOpen((o) => !o)}
                aria-expanded={isHomeCourtPeekOpen}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-extrabold text-white shrink-0 transition"
              >
                <span>{isHomeCourtPeekOpen ? 'Hide' : `Lineup ${filledSlots}/${totalSlots}`}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${isHomeCourtPeekOpen ? 'rotate-180' : ''}`}
                />
              </button>
            </div>
          </div>

          {isHomeCourtPeekOpen && (
            <div
              className="rounded-2xl border border-white/10 p-3.5 space-y-2.5 text-white"
              style={{ backgroundColor: theme.dark950 }}
            >
              {[
                { label: 'Doubles', time: m.doublesTime, list: doublesCourts },
                { label: 'Singles', time: m.singlesTime, list: singlesCourts }
              ]
                .filter((g) => g.list.length > 0)
                .map((g) => (
                  <div key={g.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wide">
                      <span style={{ color: theme.accent400 }}>{g.label}</span>
                      {g.time && <span className="text-slate-400">{g.time}</span>}
                    </div>
                    {g.list.map((c, idx) => (
                      <div key={c.id} className="flex items-start gap-2 py-0.5 text-sm font-bold leading-snug">
                        <span style={{ color: theme.accent400 }}>#{idx + 1}</span>
                        <span className="text-white">
                          {c.slots.map((pid) => getPlayerName(activeTeam, pid) || 'Open').join(' / ')}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}

              {subs.length > 0 && (
                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400">
                    Matchplay / Subs ({subs.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {subs.map((sub) => (
                      <span
                        key={sub.id}
                        className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/10 text-xs font-bold text-white"
                      >
                        {sub.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* ATTACHED SUBS & SEASON RECORD STRIP */}
        <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
          <div className="min-w-0 truncate">
            <span className={subtleText}>Subs: </span>
            <span className="font-extrabold">
              {subs.length > 0
                ? `${subs.length} (${subs[0].name}${subs.length > 1 ? ` +${subs.length - 1}` : ''})`
                : 'None'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setExportSubTab('history');
              navigateStep(3);
            }}
            className="min-w-0 truncate text-right hover:opacity-80 shrink-0 max-w-[55%]"
          >
            <span className={subtleText}>Season: </span>
            <span className="font-extrabold">{seasonSummary}</span>
          </button>
        </div>
      </div>

      {/* ACTION CARD WITH NAVY/LIME PILL */}
      <div className={`rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-2.5 shadow-sm ${cardSurface}`}>
        <span className="text-sm font-bold leading-snug">{primaryAction.text}</span>
        <button
          type="button"
          onClick={primaryAction.onClick}
          {...btnProps(primaryAction.isDestructive ? 'destructive' : 'primary', 'sm', 'shrink-0')}
        >
          {primaryAction.icon === 'reset' && <RotateCcw className="w-3.5 h-3.5" />}
          <span>{primaryAction.cta}</span>
          {primaryAction.icon === 'arrow' && <ArrowRight className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}
