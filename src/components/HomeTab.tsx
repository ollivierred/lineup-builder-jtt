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
import { ArrowRight, ChevronDown, Lock, RotateCcw } from './Icons';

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
  isDetailsLocked: boolean;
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
  hasDetails: boolean;
  isShortPlayers: boolean;
  isCovered: boolean;
  isLogged: boolean;
  isReady: boolean;
  badgeText: string;
  badgeClass: string;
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

  if (isLogged) {
    badgeText = 'Logged';
    badgeClass = 'bg-emerald-500 text-white';
  } else if (isShortPlayers) {
    const shortBy = minPlayersNeeded - inCount;
    badgeText = `Short ${shortBy}`;
    badgeClass = 'bg-rose-500 text-white';
  } else if (isReady && hasDetails) {
    badgeText = 'Ready';
    badgeClass = 'bg-emerald-500 text-white';
  } else if (pendingCount > 0) {
    badgeText = `${pendingCount} ?`;
    badgeClass = 'bg-amber-400 text-slate-950';
  } else if (openSlots > 0) {
    badgeText = `${openSlots} Open`;
    badgeClass = 'bg-sky-500/15 text-sky-600 dark:text-sky-300';
  }

  return {
    team,
    inCount,
    pendingCount,
    outCount,
    totalSlots,
    filledSlots,
    minPlayersNeeded,
    hasDetails,
    isShortPlayers,
    isCovered,
    isLogged,
    isReady,
    badgeText,
    badgeClass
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
  isDetailsLocked,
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
  const m = activeTeam.matchInfo;
  const { cardSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;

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

  const goMatchDetails = () => {
    setCheckInSubTab('details');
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-5 items-start">
      <div className="lg:col-span-7 space-y-3.5 min-w-0">
        {/* ACTIVE MATCH HERO CARD (PRIMARY MATCH-DAY ANCHOR) */}
        <div className={`rounded-3xl border shadow-md overflow-hidden ${cardSurface}`}>
        <section className="text-white p-3.5 space-y-2.5" style={{ backgroundColor: theme.dark900 }}>
          {/* Tappable Match Header -> Jumps to Check-In Details */}
          <button
            type="button"
            onClick={goMatchDetails}
            aria-label={`Open match details for ${activeTeam.name}`}
            className="block w-full text-left rounded-2xl p-3 space-y-2 hover:bg-white/5 active:bg-white/10 transition"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-xl font-black tracking-tight text-white leading-tight truncate">
                  {activeTeam.name}
                </h2>
                <div className="text-xs font-extrabold uppercase tracking-wide mt-1 tabular-nums" style={{ color: theme.accent400 }}>
                  {m.date || 'Date TBD'}
                  {m.checkInTime ? ` · ${m.checkInTime}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {isDetailsLocked && (
                  <span
                    className="w-6 h-6 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-slate-200"
                    title="Match details locked"
                  >
                    <Lock className="w-3 h-3" />
                  </span>
                )}
                <span
                  className="px-2.5 py-0.5 rounded-full text-xs font-black uppercase tracking-wide"
                  style={{ backgroundColor: theme.accent400, color: theme.accentText }}
                >
                  {m.homeAway || 'Home'}
                </span>
              </div>
            </div>

            <div className="space-y-0.5">
              <p className="text-sm font-medium text-slate-200 leading-snug">
                vs {m.opponent || 'Opponent TBD'} · {m.location || 'Site TBD'}
              </p>
              <p className="text-xs font-semibold text-slate-400 tabular-nums">
                Doubles {m.doublesTime || '—'} · Singles {m.singlesTime || '—'}
              </p>
            </div>
          </button>

          {/* TRANSLUCENT COVERAGE & LINEUP PANEL */}
          <div className="rounded-2xl bg-white/10 border border-white/10 p-3 space-y-2">
            <div
              className={`text-xs font-extrabold tabular-nums ${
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
                className="flex items-center gap-1.5 min-h-[36px] hover:opacity-85 transition"
              >
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-[11px] font-black tabular-nums">
                  {inCount} IN
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-amber-300 text-[11px] font-black tabular-nums">
                  {pendingCount} ?
                </span>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/30 text-rose-300 text-[11px] font-black tabular-nums">
                  {outCount} OUT
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsHomeCourtPeekOpen((o) => !o)}
                aria-expanded={isHomeCourtPeekOpen}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-extrabold text-white shrink-0 tabular-nums transition"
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
                      {g.time && <span className="text-slate-400 tabular-nums">{g.time}</span>}
                    </div>
                    {g.list.map((c, idx) => (
                      <div key={c.id} className="flex items-start gap-2 py-0.5 text-sm font-bold leading-snug">
                        <span className="tabular-nums" style={{ color: theme.accent400 }}>#{idx + 1}</span>
                        <span className="text-white">
                          {c.slots.map((pid) => getPlayerName(activeTeam, pid) || 'Open').join(' / ')}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}

              {subs.length > 0 && (
                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-400 tabular-nums">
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

              <div className="pt-2 border-t border-white/10 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => navigateStep(2)}
                  className="inline-flex items-center gap-1 text-xs font-extrabold hover:opacity-85 transition"
                  style={{ color: theme.accent400 }}
                >
                  <span>Edit Lineup</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* ATTACHED DETAILS STATUS & SEASON RECORD STRIP */}
        <div className="px-4 py-1 flex items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={goMatchDetails}
            className="min-h-[40px] py-2 inline-flex items-center gap-1.5 min-w-0 truncate hover:opacity-80 transition"
          >
            {isDetailsLocked ? (
              <>
                <Lock className={`w-3.5 h-3.5 shrink-0 ${subtleText}`} />
                <span className="font-bold">Details Locked</span>
              </>
            ) : activeStatus.hasDetails ? (
              <>
                <span className={subtleText}>Details:</span>
                <span className="font-extrabold">Ready</span>
              </>
            ) : (
              <span className="font-extrabold text-amber-600 dark:text-amber-400">Add Match Details</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setExportSubTab('history');
              navigateStep(3);
            }}
            className="min-h-[40px] py-2 min-w-0 truncate text-right hover:opacity-80 shrink-0 max-w-[55%] transition"
          >
            <span className={subtleText}>Season: </span>
            <span className="font-extrabold tabular-nums">{seasonSummary}</span>
          </button>
        </div>
      </div>

      {/* NEXT ACTION CARD (DIRECTLY BELOW HERO) */}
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

      {/* MY TEAMS CARD */}
      <div className={`lg:col-span-5 min-w-0 rounded-2xl border shadow-sm ${cardSurface}`}>
        <div
          className={`px-3.5 py-2 rounded-t-2xl border-b flex items-center justify-between gap-2 ${borderLineClass} ${
            isDarkMode ? 'bg-slate-900/80' : 'bg-slate-50/90'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className={`text-xs font-extrabold uppercase tracking-wider ${subtleText}`}>My Teams</span>
            <span className={`text-xs font-bold tabular-nums ${subtleText}`}>
              · {readySquadsCount}/{teams.length} Ready
            </span>
          </div>
          <button
            type="button"
            onClick={openResetConfirmModal}
            aria-label="Reset teams for next week"
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition ${
              isDarkMode
                ? 'bg-slate-800 text-slate-300 hover:text-rose-300 hover:bg-rose-500/15'
                : 'bg-slate-200/70 text-slate-700 hover:text-rose-600 hover:bg-rose-500/10'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>

        <div className={`divide-y rounded-b-2xl overflow-hidden ${dividerClass}`}>
          {teamStatuses.map((s) => {
            const isSelected = s.team.id === activeTeam.id;
            return (
              <button
                key={s.team.id}
                type="button"
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => selectTeam(s.team.id)}
                className={`w-full min-h-[56px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition ${
                  isSelected
                    ? isDarkMode
                      ? 'bg-slate-800/80'
                      : 'bg-slate-100/90'
                    : isDarkMode
                      ? 'hover:bg-slate-800/40'
                      : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isSelected ? '' : 'opacity-0'
                    }`}
                    style={isSelected ? { backgroundColor: theme.accent400 } : undefined}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-black truncate">{s.team.name}</div>
                    <div className={`text-xs font-semibold truncate tabular-nums ${subtleText}`}>
                      {s.team.matchInfo.date || 'Date TBD'}
                      {s.team.matchInfo.checkInTime ? ` · ${s.team.matchInfo.checkInTime}` : ''} · {s.inCount}/
                      {s.minPlayersNeeded} IN · {s.filledSlots}/{s.totalSlots} spots
                    </div>
                  </div>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black shrink-0 tabular-nums ${s.badgeClass}`}>
                  {s.badgeText}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
