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
import { getPlayerName, getTeamCoverageMetrics } from '../utils/teamHelpers';
import { HomeReadinessSegment } from './HomeReadinessSegment';
import { ArrowRight, ChevronRight, Lock, RotateCcw } from './Icons';
import { TennisCourtSvg } from './TennisCourtSvg';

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
  totalMatches: number;
  filledMatches: number;
  totalSlots: number;
  filledSlots: number;
  standardMinPlayers: number;
  playableMinPlayers: number;
  hasDetails: boolean;
  isShortPlayers: boolean;
  isCovered: boolean;
  isSplitHourPlayable: boolean;
  isLogged: boolean;
  isReady: boolean;
  isPendingBadge: boolean;
  badgeText: string;
  badgeClass: string;
}

function getTeamDashboardStatus(team: Team, sessionLoggedTeamIds: Set<string>): TeamDashboardStatus {
  const m = getTeamCoverageMetrics(team);
  const hasDetails = Boolean(
    team.matchInfo.date.trim() && team.matchInfo.opponent.trim() && team.matchInfo.location.trim()
  );
  const checkInDone = team.players.length > 0 && m.pendingCount === 0;
  const lineupDone = m.totalMatches > 0 && m.filledMatches === m.totalMatches;
  const isLogged = sessionLoggedTeamIds.has(team.id);
  const isReady = m.isPlayable && checkInDone && lineupDone;

  let badgeText = 'Details';
  let badgeClass = 'bg-slate-500/15 text-slate-600 dark:text-slate-300';
  let isPendingBadge = false;

  if (isLogged) {
    badgeText = 'Logged';
    badgeClass = 'bg-emerald-500 text-white';
  } else if (m.isShortPlayers) {
    const shortBy = Math.max(0, m.playableMinPlayers - m.inCount);
    badgeText = `Short ${shortBy}`;
    badgeClass = 'bg-rose-500 text-white';
  } else if (isReady && hasDetails) {
    badgeText = m.isSplitHourPlayable ? 'Split Hr' : 'Ready';
    badgeClass = m.isSplitHourPlayable
      ? 'bg-amber-400 text-slate-950'
      : 'bg-emerald-500 text-white';
  } else if (m.pendingCount > 0) {
    badgeText = `${m.pendingCount} ?`;
    badgeClass = 'bg-amber-400 text-slate-950';
    isPendingBadge = true;
  } else if (m.openSlots > 0) {
    const openMatches = Math.max(1, m.totalMatches - m.filledMatches);
    badgeText = `${openMatches} Open`;
    badgeClass = 'bg-sky-500/15 text-sky-600 dark:text-sky-300';
  }

  return {
    team,
    inCount: m.inCount,
    pendingCount: m.pendingCount,
    outCount: m.outCount,
    totalMatches: m.totalMatches,
    filledMatches: m.filledMatches,
    totalSlots: m.totalSlots,
    filledSlots: m.filledSlots,
    standardMinPlayers: m.standardMinPlayers,
    playableMinPlayers: m.playableMinPlayers,
    hasDetails,
    isShortPlayers: m.isShortPlayers,
    isCovered: m.isStandardCovered,
    isSplitHourPlayable: m.isSplitHourPlayable,
    isLogged,
    isReady,
    isPendingBadge,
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

  const goScorecard = () => {
    setExportSubTab('scorecard');
    navigateStep(3);
  };

  const goSeasonHistory = () => {
    setExportSubTab('history');
    navigateStep(3);
  };

  const goTeamFollowUpMessages = (teamId: string) => {
    selectTeam(teamId);
    setCheckInSubTab('messages');
    setCheckInTextMode('followup');
    navigateStep(1);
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
          text: `${activeTeam.name} is short ${activeStatus.playableMinPlayers - inCount} player${
            activeStatus.playableMinPlayers - inCount === 1 ? '' : 's'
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

  const courtGroups = [
    { label: 'Doubles', time: m.doublesTime, list: doublesCourts },
    { label: 'Singles', time: m.singlesTime, list: singlesCourts }
  ].filter((g) => g.list.length > 0);

  const orderedCourts = [...doublesCourts, ...singlesCourts];

  const renderHeroPrimaryCta = (onLightSurface = false) => (
    <button
      type="button"
      onClick={primaryAction.onClick}
      className={`min-h-[40px] phone-landscape:min-h-[32px] px-4 phone-landscape:px-3 py-2 phone-landscape:py-1 rounded-full text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm transition active:scale-[0.98] ${
        primaryAction.isDestructive
          ? 'bg-rose-500 hover:bg-rose-600 text-white'
          : 'hover:brightness-95'
      }`}
      style={
        primaryAction.isDestructive
          ? undefined
          : onLightSurface
            ? { backgroundColor: theme.dark900, color: theme.accent400 }
            : { backgroundColor: theme.accent400, color: theme.accentText }
      }
    >
      {primaryAction.icon === 'reset' && <RotateCcw className="w-3.5 h-3.5" />}
      <span>{primaryAction.cta}</span>
      {primaryAction.icon === 'arrow' && <ArrowRight className="w-3.5 h-3.5" />}
    </button>
  );

  const renderExpandableDarkLineup = () => (
    <div
      className="rounded-2xl border border-white/10 p-4 space-y-3 text-white"
      style={{ backgroundColor: theme.dark950 }}
    >
      <div className="space-y-3.5">
        {courtGroups.map((g) => (
          <div key={g.label} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wide">
              <span style={{ color: theme.accent400 }}>{g.label}</span>
              {g.time && <span className="text-slate-400 tabular-nums">{g.time}</span>}
            </div>
            {g.list.map((c, idx) => (
              <div key={c.id} className="flex items-start gap-2 py-0.5 text-sm font-bold leading-snug">
                <span className="tabular-nums" style={{ color: theme.accent400 }}>
                  #{idx + 1}
                </span>
                <span className="text-white">
                  {c.slots.map((pid) => getPlayerName(activeTeam, pid) || 'Open').join(' / ')}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>

      {subs.length > 0 && (
        <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
          <span className="font-extrabold uppercase tracking-wide text-slate-400 tabular-nums">
            Matchplay / Subs ({subs.length}):
          </span>
          <span className="font-bold text-slate-100">{subs.map((sub) => sub.name).join(' · ')}</span>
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
  );

  const renderTeamRows = () => (
    <div
      className={`divide-y ${dividerClass} ${
        teams.length > 1 ? 'md:divide-y-0 md:grid md:grid-cols-2 phone-landscape:block phone-landscape:divide-y' : ''
      }`}
    >
      {teamStatuses.map((s, idx) => {
        const isSelected = s.team.id === activeTeam.id;
        const rowSurface = isSelected
          ? isDarkMode
            ? 'bg-slate-800/80'
            : 'bg-slate-100/90'
          : isDarkMode
            ? 'hover:bg-slate-800/40'
            : 'hover:bg-slate-50';
        const tabletGridBorder =
          teams.length > 1
            ? `md:border-b phone-landscape:border-b-0 ${idx % 2 === 0 ? 'md:border-r phone-landscape:border-r-0' : ''} ${borderLineClass}`
            : '';

        if (s.isPendingBadge) {
          return (
            <div
              key={s.team.id}
              className={`w-full min-h-[60px] phone-landscape:min-h-[48px] flex items-center justify-between gap-2 transition ${rowSurface} ${tabletGridBorder}`}
            >
              <button
                type="button"
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => selectTeam(s.team.id)}
                className="flex-1 min-w-0 min-h-[60px] phone-landscape:min-h-[48px] pl-4 phone-landscape:pl-3 pr-1 py-2.5 phone-landscape:py-1.5 flex items-center gap-2.5 phone-landscape:gap-2 text-left"
              >
                <span
                  className={`w-2 h-2 phone-landscape:w-1.5 phone-landscape:h-1.5 rounded-full shrink-0 ${isSelected ? '' : 'opacity-0'}`}
                  style={isSelected ? { backgroundColor: theme.accent400 } : undefined}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-sm phone-landscape:text-[13px] font-black leading-tight truncate">{s.team.name}</div>
                  <div className={`text-xs phone-landscape:text-[11px] font-semibold truncate phone-landscape:whitespace-normal phone-landscape:leading-tight phone-landscape:mt-0.5 tabular-nums ${subtleText}`}>
                    <span>
                      {s.team.matchInfo.date || 'Date TBD'}
                      {s.team.matchInfo.checkInTime ? ` · ${s.team.matchInfo.checkInTime}` : ''}
                    </span>
                    <span className="phone-landscape:hidden"> · </span>
                    <span className="phone-landscape:block">
                      {s.inCount} IN · {s.filledMatches}/{s.totalMatches} matches
                    </span>
                  </div>
                </div>
              </button>
              <div className="pr-4 phone-landscape:pr-3 shrink-0">
                <button
                  type="button"
                  onClick={() => goTeamFollowUpMessages(s.team.id)}
                  aria-label={`Open follow-up messages for ${s.pendingCount} pending player${
                    s.pendingCount === 1 ? '' : 's'
                  } on ${s.team.name}`}
                  title="Open Follow-Up Messages"
                  className={`min-h-[32px] phone-landscape:min-h-[26px] px-3 phone-landscape:px-2.5 py-1 phone-landscape:py-0.5 rounded-full text-xs phone-landscape:text-[11px] font-black tabular-nums inline-flex items-center justify-center shadow-xs hover:brightness-95 active:scale-95 transition ${s.badgeClass}`}
                >
                  {s.badgeText}
                </button>
              </div>
            </div>
          );
        }

        return (
          <button
            key={s.team.id}
            type="button"
            aria-current={isSelected ? 'true' : undefined}
            onClick={() => selectTeam(s.team.id)}
            className={`w-full min-h-[60px] phone-landscape:min-h-[48px] px-4 phone-landscape:px-3 py-2.5 phone-landscape:py-1.5 flex items-center justify-between gap-3 phone-landscape:gap-2 text-left transition ${rowSurface} ${tabletGridBorder}`}
          >
            <div className="flex items-center gap-2.5 phone-landscape:gap-2 min-w-0 flex-1">
              <span
                className={`w-2 h-2 phone-landscape:w-1.5 phone-landscape:h-1.5 rounded-full shrink-0 ${isSelected ? '' : 'opacity-0'}`}
                style={isSelected ? { backgroundColor: theme.accent400 } : undefined}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-sm phone-landscape:text-[13px] font-black leading-tight truncate">{s.team.name}</div>
                <div className={`text-xs phone-landscape:text-[11px] font-semibold truncate phone-landscape:whitespace-normal phone-landscape:leading-tight phone-landscape:mt-0.5 tabular-nums ${subtleText}`}>
                  <span>
                    {s.team.matchInfo.date || 'Date TBD'}
                    {s.team.matchInfo.checkInTime ? ` · ${s.team.matchInfo.checkInTime}` : ''}
                  </span>
                  <span className="phone-landscape:hidden"> · </span>
                  <span className="phone-landscape:block">
                    {s.inCount} IN · {s.filledMatches}/{s.totalMatches} matches
                  </span>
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
  );

  const readinessProps = {
    players: activeTeam.players,
    courts: activeTeam.courts,
    inCount,
    pendingCount,
    outCount,
    playableMinPlayers: activeStatus.playableMinPlayers,
    subsCount: subs.length,
    isShortPlayers: activeStatus.isShortPlayers,
    isCovered: activeStatus.isCovered,
    isSplitHourPlayable: activeStatus.isSplitHourPlayable,
    filledSlots,
    totalSlots,
    isLineupOpen: isHomeCourtPeekOpen,
    onToggleLineup: () => setIsHomeCourtPeekOpen((o) => !o),
    onOpenCheckIn: goCheckInPlayers,
    onOpenLineup: () => navigateStep(2),
    theme
  };

  return (
    <>
      {/* ================================================================ */}
      {/* PHONE & TABLET PORTRAIT HOME LAYOUT (< lg)                       */}
      {/* ================================================================ */}
      <div className="lg:hidden space-y-4 phone-landscape:space-y-0 phone-landscape:grid phone-landscape:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] phone-landscape:gap-2.5 phone-landscape:items-stretch">
        <section
          className="rounded-3xl phone-landscape:rounded-2xl border border-white/10 shadow-md overflow-hidden text-white p-4 sm:p-5 md:p-6 phone-landscape:p-3.5 space-y-4 phone-landscape:space-y-2.5 phone-landscape:flex phone-landscape:flex-col phone-landscape:justify-between"
          style={{ backgroundColor: theme.dark900 }}
        >
          <div className="min-w-0 space-y-1.5 phone-landscape:space-y-1">
            <div className="flex items-center justify-between gap-2 phone-landscape:gap-1.5 text-xs phone-landscape:text-[11px] tabular-nums">
              <button
                type="button"
                onClick={goMatchDetails}
                className="min-w-0 flex items-center gap-1.5 phone-landscape:gap-1 font-extrabold uppercase tracking-wider text-left truncate hover:opacity-85 transition"
              >
                <span style={{ color: theme.accent400 }}>{m.homeAway || 'Home'}</span>
                <span className="text-white/25">·</span>
                <span className="text-slate-200 truncate">{m.date || 'Date TBD'}</span>
                {isDetailsLocked && <Lock className="w-3 h-3 text-slate-400 shrink-0 ml-0.5" />}
              </button>

              <button
                type="button"
                onClick={goSeasonHistory}
                className="inline-flex items-center gap-1 text-xs phone-landscape:text-[11px] font-bold text-slate-300 hover:text-white shrink-0 transition"
              >
                <span className="text-slate-400">Season</span>
                <span className="font-extrabold text-white">{seasonSummary}</span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>

            <button
              type="button"
              onClick={goMatchDetails}
              aria-label={`Open match details for ${activeTeam.name}`}
              className="block w-full text-left rounded-2xl -mx-2 px-2 py-1 phone-landscape:py-0.5 hover:bg-white/5 active:bg-white/10 transition space-y-1 phone-landscape:space-y-0.5"
            >
              <h2 className="text-2xl md:text-3xl phone-landscape:text-lg font-black tracking-tight text-white leading-tight truncate">
                {activeTeam.name}
              </h2>
              <div className="text-sm phone-landscape:text-xs font-semibold text-slate-200 leading-snug">
                vs {m.opponent || 'Opponent TBD'} · {m.location || 'Site TBD'}
              </div>
              <div className="text-xs phone-landscape:text-[11px] font-semibold text-slate-400 leading-snug tabular-nums">
                {m.checkInTime ? `Check-In ${m.checkInTime} · ` : ''}
                Doubles {m.doublesTime || '—'} · Singles {m.singlesTime || '—'}
              </div>
            </button>
          </div>

          <div className="space-y-3.5 phone-landscape:space-y-2 phone-landscape:flex-1 phone-landscape:flex phone-landscape:flex-col">
            <HomeReadinessSegment {...readinessProps} showLineupToggle={true} />
            {isHomeCourtPeekOpen && renderExpandableDarkLineup()}

            <div className="border-t border-white/10 pt-3.5 phone-landscape:pt-2 phone-landscape:mt-auto flex items-center justify-between gap-3 phone-landscape:gap-2">
              <span className="text-xs phone-landscape:text-[11px] font-semibold text-slate-300 leading-snug min-w-0">
                {primaryAction.text}
              </span>
              {renderHeroPrimaryCta()}
            </div>
          </div>
        </section>

        {/* TABLET PORTRAIT ORDER OF PLAY CARD (md to < lg, hidden in short phone landscape where Hero sits beside Teams) */}
        <section className={`hidden md:block phone-landscape:hidden min-w-0 rounded-2xl border shadow-sm overflow-hidden ${cardSurface}`}>
          <div
            className={`px-5 py-3.5 border-b flex items-center justify-between gap-3 ${borderLineClass} ${
              isDarkMode ? 'bg-slate-900/80' : 'bg-slate-50/90'
            }`}
          >
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
              <h3 className="text-xs font-black uppercase tracking-[0.14em]">Order of Play</h3>
              <span className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                {activeStatus.filledMatches}/{activeStatus.totalMatches} Matches Set
                {subs.length > 0 ? ` · ${subs.length} ${subs.length === 1 ? 'Sub' : 'Subs'}` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigateStep(2)}
              {...btnProps('secondary', 'sm', 'whitespace-nowrap shrink-0')}
            >
              <span>Edit Lineup</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className={`divide-y ${dividerClass}`}>
            {orderedCourts.length === 0 ? (
              <div className={`px-5 py-8 text-center space-y-2.5 ${subtleText}`}>
                <p className="text-sm font-semibold">No courts scheduled for this match yet.</p>
                <button type="button" onClick={() => navigateStep(2)} {...btnProps('primary', 'sm')}>
                  Build Lineup
                </button>
              </div>
            ) : (
              orderedCourts.map((court, idx) => {
                const courtTime = court.timeSlot === '1st Hr' ? m.doublesTime : m.singlesTime;
                const slotNames = court.slots.map((pid) => getPlayerName(activeTeam, pid));
                const isFilled = court.slots.length > 0 && court.slots.every(Boolean);

                return (
                  <button
                    key={court.id}
                    type="button"
                    onClick={() => navigateStep(2)}
                    aria-label={`Edit ${court.label} lineup`}
                    className={`w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left transition ${
                      isDarkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/90'
                    }`}
                  >
                    <div className="w-36 shrink-0">
                      <div className={`text-[11px] font-extrabold uppercase tracking-wider tabular-nums ${subtleText}`}>
                        Court {idx + 1} · {court.timeSlot}
                      </div>
                      <div
                        className="text-sm font-black uppercase tracking-wide mt-0.5"
                        style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                      >
                        {court.label}
                      </div>
                      {courtTime && (
                        <div className={`text-xs font-semibold tabular-nums mt-0.5 ${subtleText}`}>
                          {courtTime}
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="text-base font-black tracking-tight leading-snug break-words">
                        {slotNames.map((name, sIdx) => (
                          <span key={sIdx}>
                            {sIdx > 0 && <span className={`mx-2 font-semibold ${subtleText}`}>/</span>}
                            <span className={name ? '' : isDarkMode ? 'text-amber-300' : 'text-amber-700'}>
                              {name || '+ Open Spot'}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-3.5 shrink-0">
                      <div
                        aria-hidden="true"
                        className={`w-[62px] h-[34px] rounded-[5px] overflow-hidden border shrink-0 shadow-2xs ${
                          isDarkMode ? 'border-white/15' : 'border-black/15'
                        }`}
                      >
                        <TennisCourtSvg
                          courtType={court.type}
                          isDarkMode={isDarkMode}
                          className="w-full h-full"
                        />
                      </div>
                      <span
                        className={`text-xs font-black uppercase tracking-wider w-10 text-right ${
                          isFilled
                            ? isDarkMode
                              ? 'text-emerald-400'
                              : 'text-emerald-700'
                            : isDarkMode
                              ? 'text-amber-300'
                              : 'text-amber-700'
                        }`}
                      >
                        {isFilled ? 'Set' : 'Open'}
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {subs.length > 0 && (
            <div
              className={`px-5 py-3 border-t text-xs leading-relaxed ${borderLineClass} ${
                isDarkMode ? 'bg-slate-900/60 text-slate-300' : 'bg-slate-50/75 text-slate-700'
              }`}
            >
              <span className="font-extrabold uppercase tracking-wider mr-1.5">
                Bench ({subs.length}):
              </span>
              <span className="font-semibold">{subs.map((s) => s.name).join(' · ')}</span>
            </div>
          )}
        </section>

        <div className={`min-w-0 rounded-2xl border shadow-sm overflow-hidden phone-landscape:flex phone-landscape:flex-col ${cardSurface}`}>
          <div
            className={`px-4 md:px-5 phone-landscape:px-3 py-2.5 md:py-3 phone-landscape:py-2 border-b flex items-center justify-between gap-2 shrink-0 ${borderLineClass} ${
              isDarkMode ? 'bg-slate-900/80' : 'bg-slate-50/90'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={`text-xs phone-landscape:text-[11px] font-extrabold uppercase tracking-wider shrink-0 ${subtleText}`}>
                My Teams
              </span>
              <span className={`text-xs phone-landscape:text-[11px] font-bold tabular-nums truncate ${subtleText}`}>
                · {readySquadsCount}/{teams.length} Ready
              </span>
            </div>
            <button
              type="button"
              onClick={openResetConfirmModal}
              aria-label="Reset teams for next week"
              {...btnProps('destructive', 'sm', 'whitespace-nowrap shrink-0 phone-landscape:min-h-[28px] phone-landscape:px-2.5 phone-landscape:text-[11px]')}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
          {renderTeamRows()}
        </div>
      </div>

      {/* ================================================================ */}
      {/* DESKTOP DASHBOARD (lg+): COACH'S CLIPBOARD + ORDER OF PLAY       */}
      {/* ================================================================ */}
      <div
        className={`hidden lg:flex lg:flex-1 lg:flex-col min-h-0 ${
          isDarkMode ? 'bg-[#0B1424]' : 'bg-white'
        }`}
      >
        {/* Full-Width Athletic Command Header */}
        <section className={`shrink-0 px-6 xl:px-10 py-5 border-b flex flex-wrap items-center justify-between gap-4 xl:gap-6 ${borderLineClass}`}>
          <button
            type="button"
            onClick={goMatchDetails}
            aria-label={`Open match details for ${activeTeam.name}`}
            className="min-w-0 flex-1 text-left group space-y-1"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-extrabold uppercase tracking-[0.14em] tabular-nums">
              <span style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}>
                {m.homeAway || 'Home'}
              </span>
              <span className={subtleText}>·</span>
              <span className={subtleText}>{m.date || 'Date TBD'}</span>
              {m.checkInTime && (
                <>
                  <span className={subtleText}>·</span>
                  <span className={subtleText}>Check-In {m.checkInTime}</span>
                </>
              )}
              {isDetailsLocked && <Lock className={`w-3.5 h-3.5 ${subtleText}`} />}
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-2xl xl:text-4xl font-black tracking-tight leading-none group-hover:opacity-80 transition">
                {activeTeam.name}
              </h2>
              <span className={`text-sm font-bold ${subtleText}`}>
                vs {m.opponent || 'Opponent TBD'} · {m.location || 'Site TBD'}
              </span>
            </div>
          </button>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <div className={`text-[11px] font-extrabold uppercase tracking-wider ${subtleText}`}>
                Next Step
              </div>
              <div className="text-xs font-bold max-w-[210px] xl:max-w-[240px] truncate">{primaryAction.text}</div>
            </div>
            {renderHeroPrimaryCta(!isDarkMode)}
          </div>
        </section>

        {/* EDITORIAL ORDER OF PLAY — PRIMARY MATCHDAY STAGE */}
        <section className="flex-1 flex flex-col min-w-0 border-b border-transparent">
          <div
            className={`px-6 xl:px-10 py-4 border-b flex items-center justify-between gap-4 shrink-0 ${borderLineClass} ${
              isDarkMode ? 'bg-[#0F1B2E]/70' : 'bg-[#F8FAFC]'
            }`}
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 min-w-0">
              <h3 className="text-sm font-black uppercase tracking-[0.14em]">
                Order of Play
              </h3>
              <span className={`text-xs font-bold tabular-nums ${subtleText}`}>
                {activeStatus.filledMatches}/{activeStatus.totalMatches} Matches Set · Doubles {m.doublesTime || 'TBD'} · Singles {m.singlesTime || 'TBD'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigateStep(2)}
              {...btnProps('secondary', 'sm', 'whitespace-nowrap shrink-0')}
            >
              <span>Edit Lineup</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className={`flex-1 flex flex-col divide-y ${dividerClass}`}>
            {orderedCourts.length === 0 ? (
              <div className={`flex-1 flex flex-col items-center justify-center p-10 text-center gap-3 ${subtleText}`}>
                <p className="text-sm font-semibold">No courts scheduled for this match yet.</p>
                <button
                  type="button"
                  onClick={() => navigateStep(2)}
                  {...btnProps('primary', 'md')}
                >
                  Build Lineup
                </button>
              </div>
            ) : (
              orderedCourts.map((court, idx) => {
                const isDoubles = court.type !== 'Singles';
                const courtTime = court.timeSlot === '1st Hr' ? m.doublesTime : m.singlesTime;
                const slotNames = court.slots.map((pid) => getPlayerName(activeTeam, pid));
                const isFilled = court.slots.length > 0 && court.slots.every(Boolean);

                return (
                  <button
                    key={court.id}
                    type="button"
                    onClick={() => navigateStep(2)}
                    aria-label={`Edit ${court.label} lineup`}
                    className={`flex-1 min-h-[82px] px-6 xl:px-10 py-4 flex items-center justify-between gap-5 xl:gap-6 text-left transition ${
                      isDarkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/90'
                    }`}
                  >
                    {/* Left Wave / Court Column */}
                    <div className="w-36 xl:w-48 shrink-0">
                      <div className={`text-[11px] font-extrabold uppercase tracking-wider tabular-nums ${subtleText}`}>
                        Court {idx + 1} · {court.timeSlot}
                      </div>
                      <div
                        className="text-sm font-black uppercase tracking-wide mt-0.5"
                        style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                      >
                        {court.label}
                      </div>
                      {courtTime && (
                        <div className={`text-xs font-semibold tabular-nums mt-0.5 ${subtleText}`}>
                          {courtTime}
                        </div>
                      )}
                    </div>

                    {/* Center Player Matchup Typography */}
                    <div className="flex-1 min-w-0">
                      <div className="text-lg xl:text-xl font-black tracking-tight leading-snug break-words">
                        {slotNames.map((name, sIdx) => (
                          <span key={sIdx}>
                            {sIdx > 0 && <span className={`mx-2 font-semibold ${subtleText}`}>/</span>}
                            <span className={name ? '' : isDarkMode ? 'text-amber-300' : 'text-amber-700'}>
                              {name || '+ Open Spot'}
                            </span>
                          </span>
                        ))}
                      </div>
                      <div className={`text-xs font-semibold mt-0.5 ${subtleText}`}>
                        {isDoubles ? 'Doubles pairing' : 'Singles court'}
                      </div>
                    </div>

                    {/* Right Mini Regulation Court + Status */}
                    <div className="flex items-center gap-4 xl:gap-5 shrink-0">
                      <div
                        aria-hidden="true"
                        className={`hidden xl:block w-[74px] h-[40px] rounded-md overflow-hidden border shrink-0 shadow-2xs ${
                          isDarkMode ? 'border-white/15' : 'border-black/15'
                        }`}
                      >
                        <TennisCourtSvg
                          courtType={court.type}
                          isDarkMode={isDarkMode}
                          className="w-full h-full"
                        />
                      </div>
                      <span
                        className={`text-xs font-black uppercase tracking-wider w-12 text-right ${
                          isFilled
                            ? isDarkMode
                              ? 'text-emerald-400'
                              : 'text-emerald-700'
                            : isDarkMode
                              ? 'text-amber-300'
                              : 'text-amber-700'
                        }`}
                      >
                        {isFilled ? 'Set' : 'Open'}
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* FULL-WIDTH 3-ZONE TACTICAL STRIP */}
        <div
          className={`shrink-0 grid grid-cols-1 lg:grid-cols-12 border-t ${borderLineClass} ${
            isDarkMode ? 'bg-[#0D1729]' : 'bg-[#F8FAFC]'
          }`}
        >
          {/* Zone 1: Ball Rack Readiness (Full strip on lg, 5 cols on xl+) */}
          <div
            className={`lg:col-span-12 xl:col-span-5 p-6 flex flex-col justify-between gap-3 border-b xl:border-b-0 xl:border-r ${
              isDarkMode
                ? 'bg-[#0F1B2E] text-white border-slate-800'
                : 'bg-[#F4F6FA] text-slate-900 border-slate-200'
            }`}
          >
            <div
              className={`flex items-center justify-between text-xs font-extrabold uppercase tracking-[0.12em] ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              <span>Squad Readiness</span>
              <button
                type="button"
                onClick={goCheckInPlayers}
                className="text-xs font-extrabold hover:underline inline-flex items-center gap-1"
                style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
              >
                <span>Check-In</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <HomeReadinessSegment
              {...readinessProps}
              showLineupToggle={false}
              surface={isDarkMode ? 'dark' : 'light'}
            />
          </div>

          {/* Zone 2: Bench / Subs & Quick Jump (6 cols on lg, 4 cols on xl+) */}
          <div className={`lg:col-span-6 xl:col-span-4 p-6 flex flex-col justify-between gap-4 border-b lg:border-b-0 lg:border-r ${borderLineClass}`}>
            <div className="space-y-1.5">
              <div className={`text-xs font-extrabold uppercase tracking-[0.12em] ${subtleText}`}>
                Bench · Matchplay / Subs ({subs.length})
              </div>
              <div className="text-sm font-bold leading-relaxed">
                {subs.length > 0
                  ? subs.map((s) => s.name).join(' · ')
                  : 'All available players assigned to courts'}
              </div>
            </div>
            <div className={`pt-3 border-t flex items-center gap-3 text-xs font-extrabold ${borderLineClass}`}>
              <button type="button" onClick={goMatchDetails} className="hover:underline">
                Details
              </button>
              <span className={subtleText}>·</span>
              <button type="button" onClick={goLineupMessages} className="hover:underline">
                Lineup Texts
              </button>
              <span className={subtleText}>·</span>
              <button type="button" onClick={goScorecard} className="hover:underline">
                Scorecard
              </button>
            </div>
          </div>

          {/* Zone 3: Season Record + Reset (6 cols on lg, 3 cols on xl+) */}
          <div className="lg:col-span-6 xl:col-span-3 p-6 flex flex-col justify-between gap-4">
            <button
              type="button"
              onClick={goSeasonHistory}
              className="text-left group space-y-1"
            >
              <div className={`text-xs font-extrabold uppercase tracking-[0.12em] flex items-center justify-between ${subtleText}`}>
                <span>Season Record</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </div>
              <div className="text-3xl font-black tracking-tight tabular-nums leading-none group-hover:opacity-80 transition">
                {seasonSummary}
              </div>
              <div className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                {readySquadsCount}/{teams.length} squads ready
              </div>
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {activeStatus.isPendingBadge && (
                <button
                  type="button"
                  onClick={() => goTeamFollowUpMessages(activeTeam.id)}
                  className="min-h-[34px] px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black tabular-nums hover:brightness-95 transition whitespace-nowrap"
                >
                  Follow Up ({activeStatus.pendingCount} ?)
                </button>
              )}
              <button
                type="button"
                onClick={openResetConfirmModal}
                aria-label="Reset teams for next week"
                {...btnProps('destructive', 'sm', 'ml-auto whitespace-nowrap')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
