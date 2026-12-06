import { useEffect, useMemo, useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, TouchEvent as ReactTouchEvent } from 'react';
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
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  Info,
  LayoutGrid,
  Lock,
  MessageSquare,
  RotateCcw,
  Send
} from './Icons';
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
  onOpenCourtSlotPicker: (courtId: string, slotIdx: number) => void;
  onOpenCourtScorecard: (courtId: string) => void;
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
  statusLabel: string;
}

const TEAM_CARD_PALETTES = [
  { bg: 'linear-gradient(135deg, #0B192C 0%, #152D4F 100%)' },
  { bg: 'linear-gradient(135deg, #10223A 0%, #1B365A 100%)' },
  { bg: 'linear-gradient(135deg, #0D2034 0%, #183450 100%)' },
  { bg: 'linear-gradient(135deg, #13253E 0%, #203A5C 100%)' },
  { bg: 'linear-gradient(135deg, #0E1D31 0%, #193152 100%)' }
] as const;

function getPlayerInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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

  let statusLabel = 'Needs Details';
  let isPendingBadge = false;

  if (isLogged) {
    statusLabel = 'Match Logged';
  } else if (m.isShortPlayers) {
    const shortBy = Math.max(0, m.playableMinPlayers - m.inCount);
    statusLabel = `Short ${shortBy} Player${shortBy === 1 ? '' : 's'}`;
  } else if (isReady && hasDetails) {
    statusLabel = m.isSplitHourPlayable ? 'Split Hour Ready' : 'Lineup Ready';
  } else if (m.pendingCount > 0) {
    statusLabel = `${m.pendingCount} Pending`;
    isPendingBadge = true;
  } else if (m.openSlots > 0) {
    const openMatches = Math.max(1, m.totalMatches - m.filledMatches);
    statusLabel = `${openMatches} Open Court${openMatches === 1 ? '' : 's'}`;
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
    statusLabel
  };
}

function TripleChevron({ color }: { color: string }) {
  return (
    <svg className="w-5 h-3.5 shrink-0" viewBox="0 0 24 14" fill="none" aria-hidden="true">
      <path
        d="M2 2.5L6.5 7L2 11.5M9.5 2.5L14 7L9.5 11.5M17 2.5L21.5 7L17 11.5"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ConcentricArcs({ color, subtle = false }: { color: string; subtle?: boolean }) {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 -right-12 w-56 h-56 rounded-full blur-2xl"
        style={{
          background: color,
          opacity: subtle ? 0.06 : 0.13
        }}
      />
      <svg
        aria-hidden="true"
        className={`pointer-events-none absolute -top-10 -right-10 w-56 h-56 -rotate-12 ${
          subtle ? 'opacity-[0.09]' : 'opacity-[0.16]'
        }`}
        viewBox="30 30 132 132"
        fill="none"
      >
        <circle cx="96" cy="96" r="56" stroke={color} strokeWidth="13" />
        <path d="M56 64c22 13 22 51 0 64" stroke={color} strokeWidth="13" strokeLinecap="round" />
        <path d="M136 64c-22 13-22 51 0 64" stroke={color} strokeWidth="13" strokeLinecap="round" />
      </svg>
    </>
  );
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
  onOpenCourtSlotPicker,
  onOpenCourtScorecard,
  isDarkMode,
  theme,
  ui
}: HomeTabProps) {
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const didMountRef = useRef(false);
  const carouselTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressCarouselClickUntilRef = useRef(0);
  const programmaticScrollUntilRef = useRef(0);
  const scrollSettleTimerRef = useRef<number | null>(null);
  const scrollTriggeredTeamIdRef = useRef<string | null>(null);

  const m = activeTeam.matchInfo;
  const { cardSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;

  const teamStatuses = useMemo(
    () => teams.map((t) => getTeamDashboardStatus(t, sessionLoggedTeamIds)),
    [teams, sessionLoggedTeamIds]
  );

  const activeStatus =
    teamStatuses.find((s) => s.team.id === activeTeam.id) ||
    getTeamDashboardStatus(activeTeam, sessionLoggedTeamIds);

  const activeTeamIndex = Math.max(
    0,
    teams.findIndex((t) => t.id === activeTeam.id)
  );
  const activePalette = TEAM_CARD_PALETTES[activeTeamIndex % TEAM_CARD_PALETTES.length];

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (scrollTriggeredTeamIdRef.current === activeTeam.id) {
      scrollTriggeredTeamIdRef.current = null;
      return;
    }
    const el = cardRefs.current[activeTeam.id];
    if (el && typeof el.scrollIntoView === 'function') {
      programmaticScrollUntilRef.current = Date.now() + 500;
      const inlineMode = typeof window !== 'undefined' && window.innerWidth < 768 ? 'start' : 'nearest';
      el.scrollIntoView({ behavior: 'smooth', inline: inlineMode, block: 'nearest' });
    }
  }, [activeTeam.id]);

  useEffect(() => {
    return () => {
      if (scrollSettleTimerRef.current !== null) {
        window.clearTimeout(scrollSettleTimerRef.current);
      }
    };
  }, []);

  const scoredMatches = seasonRecord.wins + seasonRecord.losses + seasonRecord.ties;
  const seasonSummary =
    scoredMatches > 0
      ? seasonRecord.ties > 0
        ? `${seasonRecord.wins}-${seasonRecord.losses}-${seasonRecord.ties}`
        : `${seasonRecord.wins}-${seasonRecord.losses}`
      : seasonRecord.total > 0
        ? `${seasonRecord.total} logged`
        : '0-0';

  const goCheckInPlayers = (teamId?: string) => {
    if (teamId) selectTeam(teamId);
    setCheckInSubTab('players');
    navigateStep(1);
  };

  const goMatchDetails = (teamId?: string) => {
    if (teamId) selectTeam(teamId);
    setCheckInSubTab('details');
    navigateStep(1);
  };

  const goLineup = (teamId?: string) => {
    if (teamId) selectTeam(teamId);
    navigateStep(2);
  };

  const goLineupMessages = (teamId?: string) => {
    if (teamId) selectTeam(teamId);
    setExportMessageMode('lineup');
    setExportSubTab('messages');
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
          onClick: () => goCheckInPlayers()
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
            text: 'Lineup is full — ready to send messages',
            cta: 'Messages',
            icon: 'send' as const,
            isDestructive: false,
            onClick: () => goLineupMessages()
          };

  const courtGroups = [
    { label: 'Doubles', time: m.doublesTime, list: doublesCourts },
    { label: 'Singles', time: m.singlesTime, list: singlesCourts }
  ].filter((g) => g.list.length > 0);

  const orderedCourts = [...doublesCourts, ...singlesCourts];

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
    onOpenCheckIn: () => goCheckInPlayers(),
    theme
  };

  const renderHeroPrimaryCta = () => (
    <button
      type="button"
      onClick={primaryAction.onClick}
      className={`min-h-[40px] px-4 py-2 rounded-full text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition active:scale-[0.98] ${
        primaryAction.isDestructive
          ? 'bg-rose-500 hover:bg-rose-600 text-white'
          : 'hover:brightness-95'
      }`}
      style={
        primaryAction.isDestructive
          ? undefined
          : isDarkMode
            ? { backgroundColor: theme.accent400, color: theme.accentText }
            : { backgroundColor: theme.dark900, color: theme.accent400 }
      }
    >
      {primaryAction.icon === 'reset' && <RotateCcw className="w-3.5 h-3.5" />}
      {primaryAction.icon === 'send' && <Send className="w-3.5 h-3.5" />}
      <span>{primaryAction.cta}</span>
      {primaryAction.icon === 'arrow' && <ArrowRight className="w-3.5 h-3.5" />}
    </button>
  );

  const renderExpandableLineup = () => (
    <div
      className={`rounded-2xl border p-4 space-y-3 ${
        isDarkMode
          ? 'bg-[#071122] border-slate-800 text-white'
          : 'bg-slate-50 border-slate-200/90 text-slate-900'
      }`}
    >
      <div className="space-y-3">
        {courtGroups.map((g) => (
          <div key={g.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs font-extrabold tracking-wide">
              <span style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}>{g.label}</span>
              {g.time && <span className={`tabular-nums ${subtleText}`}>{g.time}</span>}
            </div>
            <div className="space-y-0.5">
              {g.list.map((c, idx) => {
                const firstOpenIdx = c.slots.findIndex((pid) => !pid);
                const isFilled = c.slots.length > 0 && firstOpenIdx === -1;
                const hasScore = Boolean(c.ourScore.trim() || c.oppScore.trim());
                const scoreLabel = hasScore
                  ? `${c.ourScore || '0'}-${c.oppScore || '0'}${
                      c.showTb && (c.ourTb.trim() || c.oppTb.trim())
                        ? ` (${c.ourTb || '0'}-${c.oppTb || '0'})`
                        : ''
                    }`
                  : '';

                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      if (!isFilled) {
                        onOpenCourtSlotPicker(c.id, Math.max(0, firstOpenIdx));
                      } else {
                        onOpenCourtScorecard(c.id);
                      }
                    }}
                    aria-label={
                      isFilled
                        ? `Enter or edit score for ${c.label}`
                        : `Assign player to open spot on ${c.label}`
                    }
                    className={`w-full -mx-1.5 px-1.5 py-1 rounded-lg flex items-center justify-between gap-2 text-left transition ${
                      isDarkMode ? 'hover:bg-white/5 active:bg-white/10' : 'hover:bg-slate-200/60 active:bg-slate-200'
                    }`}
                  >
                    <div className="flex items-baseline gap-2 min-w-0 text-sm font-bold leading-snug">
                      <span
                        className="tabular-nums shrink-0"
                        style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                      >
                        #{idx + 1}
                      </span>
                      <span className="truncate">
                        {c.slots.map((pid, sIdx) => {
                          const name = getPlayerName(activeTeam, pid);
                          return (
                            <span key={sIdx}>
                              {sIdx > 0 && <span className={`mx-1 font-normal ${subtleText}`}>/</span>}
                              <span className={name ? '' : isDarkMode ? 'text-amber-300' : 'text-amber-700'}>
                                {name || '+ Open Spot'}
                              </span>
                            </span>
                          );
                        })}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`text-xs font-extrabold tabular-nums ${
                          !isFilled
                            ? isDarkMode
                              ? 'text-amber-300'
                              : 'text-amber-700'
                            : hasScore
                              ? isDarkMode
                                ? 'text-[#C4E62D]'
                                : 'text-[#0B192C]'
                              : isDarkMode
                                ? 'text-emerald-400'
                                : 'text-emerald-700'
                        }`}
                      >
                        {!isFilled ? 'Fill Spot' : hasScore ? scoreLabel : 'Score'}
                      </span>
                      <ChevronRight className={`w-3.5 h-3.5 ${subtleText}`} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {subs.length > 0 && (
        <div className={`pt-2.5 border-t flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs ${borderLineClass}`}>
          <span className={`font-extrabold tabular-nums ${subtleText}`}>
            Bench · Subs ({subs.length})
          </span>
          <span className="font-bold">{subs.map((sub) => sub.name).join(' · ')}</span>
        </div>
      )}

      <div className={`pt-2 border-t flex items-center justify-end ${borderLineClass}`}>
        <button
          type="button"
          onClick={() => goLineup()}
          className={`inline-flex items-center gap-0.5 text-xs font-bold hover:underline transition ${subtleText}`}
        >
          <span>Edit Lineup</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  const renderRosterInitialsStack = (team: Team, onOpen: () => void, interactive = true) => {
    const inPlayers = team.players.filter((p) => p.status === 'in');
    const sourcePlayers = inPlayers.length > 0 ? inPlayers : team.players;
    const shown = sourcePlayers.slice(0, 3);
    const extraCount = Math.max(0, team.players.length - shown.length);

    return (
      <button
        type="button"
        tabIndex={interactive ? 0 : -1}
        aria-disabled={!interactive || undefined}
        onClick={(e) => {
          if (!interactive) return;
          e.stopPropagation();
          onOpen();
        }}
        aria-label={`Open roster check-in for ${team.name} (${inPlayers.length} IN of ${team.players.length})`}
        className={`flex items-center -space-x-2 shrink-0 transition ${
          interactive ? 'hover:opacity-95 active:scale-95' : 'pointer-events-none'
        }`}
      >
        {shown.map((p) => (
          <span
            key={p.id}
            title={`${p.name} (${p.status.toUpperCase()})`}
            className="w-8 h-8 rounded-full border-2 flex items-center justify-center text-[11px] font-extrabold shadow-xs"
            style={{
              borderColor: theme.dark900,
              color: theme.accentText,
              backgroundColor:
                p.status === 'in'
                  ? theme.accent400
                  : p.status === 'pending'
                    ? '#FDE68A'
                    : '#CBD5E1'
            }}
          >
            {getPlayerInitials(p.name)}
          </span>
        ))}
        {extraCount > 0 && (
          <span
            className="w-8 h-8 rounded-full border-2 bg-[#162C4A] flex items-center justify-center text-[11px] font-extrabold tabular-nums"
            style={{ borderColor: theme.dark900, color: theme.accent400 }}
          >
            +{extraCount}
          </span>
        )}
      </button>
    );
  };

  const getStatusBadgeStyle = (s: TeamDashboardStatus) => {
    const isComplete = s.isLogged || (s.isReady && s.hasDetails);
    if (isComplete) {
      return {
        tone: 'ready' as const,
        pillClass: 'border-[#C4E62D]/50 bg-[#C4E62D]/16 text-white',
        iconBg: theme.accent400,
        iconColor: theme.dark900
      };
    }
    if (s.isShortPlayers) {
      return {
        tone: 'short' as const,
        pillClass: 'border-rose-400/55 bg-rose-500/20 text-rose-100',
        iconBg: '#F43F5E',
        iconColor: '#FFFFFF'
      };
    }
    return {
      tone: 'pending' as const,
      pillClass: 'border-amber-300/45 bg-amber-400/16 text-amber-100',
      iconBg: '#FBBF24',
      iconColor: '#0B192C'
    };
  };

  const handleCarouselTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    carouselTouchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY
    };
  };

  const handleCarouselTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = carouselTouchStartRef.current;
    if (!start || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    if (Math.hypot(dx, dy) > 10) {
      suppressCarouselClickUntilRef.current = Date.now() + 350;
    }
  };

  const handleCarouselTouchEnd = () => {
    carouselTouchStartRef.current = null;
  };

  const handleCarouselClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (Date.now() < suppressCarouselClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleCarouselScroll = () => {
    suppressCarouselClickUntilRef.current = Date.now() + 260;
    if (teams.length <= 1 || Date.now() < programmaticScrollUntilRef.current) return;

    if (scrollSettleTimerRef.current !== null) {
      window.clearTimeout(scrollSettleTimerRef.current);
    }

    scrollSettleTimerRef.current = window.setTimeout(() => {
      const container = carouselRef.current;
      if (!container) return;

      const containerRect = container.getBoundingClientRect();
      const padLeft = parseFloat(window.getComputedStyle(container).paddingLeft) || 0;
      const targetLeft = containerRect.left + padLeft;

      // On 2-up tablet layouts, keep the user's selected tile if it is already fully visible.
      if (window.innerWidth >= 768) {
        const activeEl = cardRefs.current[activeTeam.id];
        if (activeEl) {
          const activeRect = activeEl.getBoundingClientRect();
          if (activeRect.left >= containerRect.left - 8 && activeRect.right <= containerRect.right + 8) {
            return;
          }
        }
      }

      const atEnd = container.scrollLeft + container.clientWidth >= container.scrollWidth - 4;
      let focusedId = activeTeam.id;

      if (atEnd) {
        focusedId = teams[teams.length - 1].id;
      } else {
        let bestDist = Infinity;
        for (const t of teams) {
          const cardEl = cardRefs.current[t.id];
          if (!cardEl) continue;
          const dist = Math.abs(cardEl.getBoundingClientRect().left - targetLeft);
          if (dist < bestDist) {
            bestDist = dist;
            focusedId = t.id;
          }
        }
      }

      if (focusedId && focusedId !== activeTeam.id) {
        scrollTriggeredTeamIdRef.current = focusedId;
        selectTeam(focusedId);
      }
    }, 130);
  };

  return (
    <>
      {/* ================================================================ */}
      {/* PHONE & TABLET DASHBOARD (< lg)                                  */}
      {/* ================================================================ */}
      <div className="lg:hidden space-y-5 phone-landscape:space-y-4">
        {/* YOUR TEAMS — HORIZONTAL FEATURED CARDS CAROUSEL */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold tracking-tight">Your Teams</h3>
            <button
              type="button"
              onClick={openResetConfirmModal}
              className={`text-xs font-bold transition hover:opacity-80 inline-flex items-center gap-1 ${subtleText}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Week</span>
            </button>
          </div>

          <div
            ref={carouselRef}
            onTouchStart={handleCarouselTouchStart}
            onTouchMove={handleCarouselTouchMove}
            onTouchEnd={handleCarouselTouchEnd}
            onTouchCancel={handleCarouselTouchEnd}
            onClickCapture={handleCarouselClickCapture}
            onScroll={handleCarouselScroll}
            className={`flex gap-3.5 overflow-x-auto snap-x snap-mandatory no-scrollbar py-1.5 ${
              teams.length > 1
                ? '-mx-3.5 px-3.5 scroll-px-3.5 md:-mx-6 md:px-6 md:scroll-px-6'
                : ''
            }`}
          >
            {teamStatuses.map((s, idx) => {
              const palette = TEAM_CARD_PALETTES[idx % TEAM_CARD_PALETTES.length];
              const isSelected = s.team.id === activeTeam.id;
              const tm = s.team.matchInfo;

              return (
                <div
                  key={s.team.id}
                  ref={(el) => {
                    cardRefs.current[s.team.id] = el;
                  }}
                  role="button"
                  tabIndex={0}
                  onClick={() => selectTeam(s.team.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectTeam(s.team.id);
                    }
                  }}
                  aria-current={isSelected ? 'true' : undefined}
                  aria-label={`Select ${s.team.name}`}
                  className={`relative overflow-hidden rounded-[26px] p-5 text-white select-none cursor-pointer transition-all active:scale-[0.99] flex flex-col justify-between ${
                    teams.length === 1
                      ? 'w-full'
                      : 'w-[calc(100%-2.25rem)] max-w-[330px] md:w-[48%] md:max-w-[360px] phone-landscape:w-[56%] shrink-0 snap-start'
                  } ${
                    isSelected
                      ? 'border-2 shadow-[0_14px_30px_-10px_rgba(11,25,44,0.38)]'
                      : 'border border-white/12 opacity-90 hover:opacity-100 shadow-md'
                  }`}
                  style={{
                    background: palette.bg,
                    borderColor: isSelected ? theme.accent400 : undefined
                  }}
                >
                  <ConcentricArcs color={theme.accent400} subtle={!isSelected} />

                  {/* TOP ROW: HOME/AWAY TAG + STATUS BADGE + QUICK MATCH DETAILS */}
                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-8 px-3.5 rounded-full border border-white/18 bg-white/8 inline-flex items-center text-[11px] font-extrabold uppercase tracking-[0.08em] shrink-0"
                        style={{ color: theme.accent400 }}
                      >
                        {tm.homeAway || 'Home'}
                      </span>

                      {(() => {
                        const badge = getStatusBadgeStyle(s);
                        return (
                          <span
                            className={`h-8 pl-1.5 pr-3 rounded-full border inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-tight truncate ${badge.pillClass}`}
                          >
                            <span
                              className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                              style={{ backgroundColor: badge.iconBg, color: badge.iconColor }}
                            >
                              {badge.tone === 'ready' ? (
                                <Check className="w-3 h-3" />
                              ) : badge.tone === 'short' ? (
                                <Info className="w-3 h-3" />
                              ) : (
                                <Clock className="w-3 h-3" />
                              )}
                            </span>
                            <span className="truncate">{s.statusLabel}</span>
                          </span>
                        );
                      })()}
                    </div>

                    <button
                      type="button"
                      tabIndex={isSelected ? 0 : -1}
                      aria-disabled={!isSelected || undefined}
                      onClick={(e) => {
                        if (!isSelected) return;
                        e.stopPropagation();
                        goMatchDetails(s.team.id);
                      }}
                      aria-label={`Match details for ${s.team.name}`}
                      className={`w-10 h-10 rounded-full border border-white/20 bg-white/10 flex items-center justify-center text-white transition shrink-0 ${
                        isSelected ? 'hover:bg-white/20 active:scale-95' : 'pointer-events-none opacity-80'
                      }`}
                    >
                      <Calendar className="w-[18px] h-[18px]" />
                    </button>
                  </div>

                  {/* TEAM NAME & MATCH SUBTITLE */}
                  <div className="relative z-10 mt-4 space-y-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <h4 className="text-[22px] font-extrabold tracking-tight leading-tight truncate">
                        {s.team.name}
                      </h4>
                    </div>
                    <p className="text-xs font-medium text-white/75 truncate tabular-nums">
                      vs {tm.opponent || 'Opponent TBD'} · {tm.date || 'Date TBD'}
                    </p>
                  </div>

                  {/* OVERLAPPING ROSTER STACK */}
                  <div className="relative z-10 mt-4 flex items-center">
                    {renderRosterInitialsStack(s.team, () => goCheckInPlayers(s.team.id), isSelected)}
                  </div>

                  {/* DIVIDER */}
                  <div className="relative z-10 my-4 border-t border-white/12" />

                  {/* BOTTOM DUAL PILL ACTIONS */}
                  <div className="relative z-10 flex items-center justify-between gap-2.5">
                    <button
                      type="button"
                      tabIndex={isSelected ? 0 : -1}
                      aria-disabled={!isSelected || undefined}
                      onClick={(e) => {
                        if (!isSelected) return;
                        e.stopPropagation();
                        goLineup(s.team.id);
                      }}
                      className={`min-h-[42px] rounded-full border border-white/18 bg-white/8 pl-1.5 pr-4 py-1 flex items-center gap-2.5 min-w-0 transition ${
                        isSelected ? 'hover:bg-white/15 active:scale-[0.98]' : 'pointer-events-none opacity-80'
                      }`}
                    >
                      <span
                        className="w-8 h-8 rounded-full border border-white/15 flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${theme.dark950}B3`, color: theme.accent400 }}
                      >
                        <LayoutGrid className="w-4 h-4" />
                      </span>
                      <span className="text-xs font-extrabold leading-none text-white tabular-nums whitespace-nowrap">
                        {s.filledMatches}/{s.totalMatches} Courts
                      </span>
                    </button>

                    <button
                      type="button"
                      tabIndex={isSelected ? 0 : -1}
                      aria-disabled={!isSelected || undefined}
                      onClick={(e) => {
                        if (!isSelected) return;
                        e.stopPropagation();
                        if (s.isPendingBadge) {
                          goTeamFollowUpMessages(s.team.id);
                        } else {
                          goLineupMessages(s.team.id);
                        }
                      }}
                      aria-label={
                        s.isPendingBadge
                          ? `Send follow-up messages for ${s.team.name}`
                          : `Open lineup messages for ${s.team.name}`
                      }
                      className={`min-h-[42px] rounded-full pl-2 pr-3 py-1.5 flex items-center gap-2 shrink-0 shadow-sm transition ${
                        isSelected ? 'hover:brightness-95 active:scale-95' : 'pointer-events-none opacity-80'
                      }`}
                      style={{ backgroundColor: theme.accent400, color: theme.accentText }}
                    >
                      <span
                        className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${theme.dark900}1A` }}
                      >
                        <MessageSquare className="w-4 h-4" />
                      </span>
                      <TripleChevron color={theme.accentText} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {teams.length > 1 && (
            <div className="flex items-center justify-center gap-1.5 pt-0.5" aria-label="Team pages">
              {teams.map((t) => {
                const isSelected = t.id === activeTeam.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectTeam(t.id)}
                    aria-label={`Switch to ${t.name}`}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`h-1.5 rounded-full transition-all ${
                      isSelected
                        ? 'w-5'
                        : isDarkMode
                          ? 'w-1.5 bg-slate-700 hover:bg-slate-600'
                          : 'w-1.5 bg-slate-300 hover:bg-slate-400'
                    }`}
                    style={
                      isSelected
                        ? { backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }
                        : undefined
                    }
                  />
                );
              })}
            </div>
          )}
        </section>

        {/* ACTIVE MATCH OVERVIEW & ORDER OF PLAY (REFERENCE LOWER SECTION) */}
        <section className="space-y-3 pt-1">
          <div className="flex items-baseline gap-2 min-w-0">
            <h3 className="text-base font-extrabold tracking-tight shrink-0">Match Overview</h3>
            <span className={`text-xs font-semibold truncate ${subtleText}`}>{activeTeam.name}</span>
          </div>

          {/* ACTIVE SQUAD READINESS & NEXT STEP CARD */}
          <div className={`rounded-[24px] border shadow-xs p-4 sm:p-5 space-y-3.5 ${cardSurface}`}>
            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
              <div className="min-w-0 flex items-center gap-1.5 font-bold truncate">
                <span
                  className="font-extrabold"
                  style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                >
                  {m.homeAway || 'Home'}
                </span>
                <span className={subtleText}>·</span>
                <span className="truncate">{m.date || 'Date TBD'}</span>
                {m.location && (
                  <>
                    <span className={subtleText}>·</span>
                    <span className={`truncate ${subtleText}`}>{m.location}</span>
                  </>
                )}
                {isDetailsLocked && <Lock className={`w-3 h-3 shrink-0 ${subtleText}`} />}
              </div>

              <button
                type="button"
                onClick={goSeasonHistory}
                className={`inline-flex items-center gap-1 font-bold shrink-0 hover:opacity-80 transition ${subtleText}`}
              >
                <span>Season {seasonSummary}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <HomeReadinessSegment
              {...readinessProps}
              showLineupToggle={true}
              surface={isDarkMode ? 'dark' : 'light'}
            />

            {isHomeCourtPeekOpen && renderExpandableLineup()}

            <div className={`border-t pt-3.5 flex items-center justify-between gap-3 ${borderLineClass}`}>
              <span className={`text-xs font-semibold leading-snug min-w-0 ${subtleText}`}>
                {primaryAction.text}
              </span>
              {renderHeroPrimaryCta()}
            </div>
          </div>
        </section>
      </div>

      {/* ================================================================ */}
      {/* DESKTOP DASHBOARD (lg+): UNIFIED MATCH DESK                      */}
      {/* ================================================================ */}
      <div
        className={`hidden lg:flex lg:flex-1 lg:flex-col min-h-0 ${
          isDarkMode ? 'bg-[#070D17]' : 'bg-[#F3F5F8]'
        }`}
      >
        <div className="flex-1 w-full max-w-6xl mx-auto px-6 xl:px-10 py-7 space-y-6 flex flex-col">
          {/* FEATURED ACTIVE TEAM HERO BANNER (SHARED VISUAL MOTIF) */}
          <section
            className="relative overflow-hidden rounded-[26px] border-2 p-6 xl:p-7 text-white shadow-[0_14px_30px_-10px_rgba(11,25,44,0.34)]"
            style={{ background: activePalette.bg, borderColor: `${theme.accent400}B3` }}
          >
            <ConcentricArcs color={theme.accent400} />

            <div className="relative z-10 flex flex-wrap items-start justify-between gap-6">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="h-8 px-3.5 rounded-full border border-white/18 bg-white/8 inline-flex items-center text-[11px] font-extrabold uppercase tracking-[0.08em]"
                    style={{ color: theme.accent400 }}
                  >
                    {m.homeAway || 'Home'}
                  </span>
                  {(() => {
                    const badge = getStatusBadgeStyle(activeStatus);
                    return (
                      <span
                        className={`h-8 pl-1.5 pr-3 rounded-full border inline-flex items-center gap-1.5 text-xs font-extrabold tracking-tight ${badge.pillClass}`}
                      >
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                          style={{ backgroundColor: badge.iconBg, color: badge.iconColor }}
                        >
                          {badge.tone === 'ready' ? (
                            <Check className="w-3 h-3" />
                          ) : badge.tone === 'short' ? (
                            <Info className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                        </span>
                        <span>{activeStatus.statusLabel}</span>
                      </span>
                    );
                  })()}
                  {isDetailsLocked && <Lock className="w-3.5 h-3.5 text-white/75" />}
                </div>
                <div className="space-y-1">
                  <h3 className="text-2xl xl:text-3xl font-extrabold tracking-tight leading-tight truncate">
                    {activeTeam.name}
                  </h3>
                  <p className="text-sm font-medium text-white/80 truncate tabular-nums">
                    vs {m.opponent || 'Opponent TBD'} · {m.date || 'Date TBD'}
                    {m.location ? ` · ${m.location}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => goMatchDetails()}
                  className="h-10 px-4 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-2 transition whitespace-nowrap"
                >
                  <Calendar className="w-4 h-4" />
                  <span>Details</span>
                </button>
              </div>
            </div>

            <div className="relative z-10 mt-6 pt-5 border-t border-white/12 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {renderRosterInitialsStack(activeTeam, () => goCheckInPlayers())}
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => goLineup()}
                  className="h-10 px-4 rounded-full border border-white/18 bg-white/8 hover:bg-white/15 text-xs font-extrabold inline-flex items-center gap-2 tabular-nums transition whitespace-nowrap"
                >
                  <LayoutGrid className="w-4 h-4" style={{ color: theme.accent400 }} />
                  <span>
                    {activeStatus.filledMatches}/{activeStatus.totalMatches} Courts
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    activeStatus.isPendingBadge
                      ? goTeamFollowUpMessages(activeTeam.id)
                      : goLineupMessages()
                  }
                  className="h-10 pl-3 pr-3.5 rounded-full hover:brightness-95 text-xs font-extrabold inline-flex items-center gap-2 shadow-sm transition whitespace-nowrap"
                  style={{ backgroundColor: theme.accent400, color: theme.accentText }}
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{activeStatus.isPendingBadge ? 'Follow Up' : 'Messages'}</span>
                  <TripleChevron color={theme.accentText} />
                </button>
              </div>
            </div>
          </section>

          {/* 2-COLUMN DESKTOP WORKSPACE: ORDER OF PLAY + READINESS / SEASON */}
          <div className="grid grid-cols-12 gap-6 items-start flex-1">
            {/* LEFT 7 COLS: ORDER OF PLAY (SINGLE UNIFIED SECTION CARD) */}
            <section className={`col-span-7 rounded-2xl border shadow-2xs overflow-hidden ${cardSurface}`}>
              <div className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${borderLineClass}`}>
                <div className="flex items-baseline gap-2.5 min-w-0">
                  <h3 className="text-sm font-extrabold tracking-tight">Order of Play</h3>
                  <span className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                    {activeStatus.filledMatches}/{activeStatus.totalMatches} Matches Set
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => goLineup()}
                  className={`text-xs font-bold hover:underline inline-flex items-center gap-0.5 shrink-0 ${subtleText}`}
                >
                  <span>Edit Lineup</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {orderedCourts.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className={`text-sm font-semibold ${subtleText}`}>
                    No courts scheduled for this match yet.
                  </p>
                  <button type="button" onClick={() => goLineup()} {...btnProps('primary', 'sm')}>
                    Build Lineup
                  </button>
                </div>
              ) : (
                <div className={`divide-y ${dividerClass}`}>
                  {orderedCourts.map((court) => {
                    const courtTime = court.timeSlot === '1st Hr' ? m.doublesTime : m.singlesTime;
                    const slotNames = court.slots.map((pid) => getPlayerName(activeTeam, pid));
                    const firstOpenIdx = court.slots.findIndex((pid) => !pid);
                    const isFilled = court.slots.length > 0 && firstOpenIdx === -1;
                    const hasScore = Boolean(court.ourScore.trim() || court.oppScore.trim());
                    const scoreLabel = hasScore
                      ? `${court.ourScore || '0'}-${court.oppScore || '0'}${
                          court.showTb && (court.ourTb.trim() || court.oppTb.trim())
                            ? ` (${court.ourTb || '0'}-${court.oppTb || '0'})`
                            : ''
                        }`
                      : '';

                    return (
                      <button
                        key={court.id}
                        type="button"
                        onClick={() => {
                          if (!isFilled) {
                            onOpenCourtSlotPicker(court.id, Math.max(0, firstOpenIdx));
                          } else {
                            onOpenCourtScorecard(court.id);
                          }
                        }}
                        aria-label={
                          isFilled
                            ? `Enter or edit score for ${court.label}`
                            : `Assign player to open spot on ${court.label}`
                        }
                        className={`w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left transition ${
                          isDarkMode ? 'hover:bg-slate-800/60' : 'hover:bg-slate-50/90'
                        }`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <div
                            aria-hidden="true"
                            className={`w-14 h-11 rounded-xl overflow-hidden border shrink-0 flex items-center justify-center p-1 ${
                              isDarkMode
                                ? 'bg-slate-900 border-slate-700/80'
                                : 'bg-slate-100/90 border-slate-200/80'
                            }`}
                          >
                            <TennisCourtSvg
                              courtType={court.type}
                              isDarkMode={isDarkMode}
                              className="w-full h-full rounded-[3px]"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-extrabold tracking-tight">
                                {court.label}
                              </span>
                              {courtTime && (
                                <span className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                                  · {courtTime}
                                </span>
                              )}
                            </div>
                            <div className="text-sm font-bold leading-snug mt-0.5 truncate">
                              {slotNames.map((name, sIdx) => (
                                <span key={sIdx}>
                                  {sIdx > 0 && <span className={`mx-1.5 font-normal ${subtleText}`}>/</span>}
                                  <span className={name ? '' : isDarkMode ? 'text-amber-300' : 'text-amber-700'}>
                                    {name || '+ Open Spot'}
                                  </span>
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span
                            className={`text-xs font-extrabold tabular-nums ${
                              !isFilled
                                ? isDarkMode
                                  ? 'text-amber-300'
                                  : 'text-amber-700'
                                : hasScore
                                  ? isDarkMode
                                    ? 'text-[#C4E62D]'
                                    : 'text-[#0B192C]'
                                  : isDarkMode
                                    ? 'text-emerald-400'
                                    : 'text-emerald-700'
                            }`}
                          >
                            {!isFilled ? 'Fill Spot' : hasScore ? scoreLabel : 'Score'}
                          </span>
                          <ChevronRight className={`w-4 h-4 ${subtleText}`} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div
                className={`px-5 py-3.5 border-t flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 ${borderLineClass} ${
                  isDarkMode ? 'bg-white/[0.02]' : 'bg-slate-50/70'
                }`}
              >
                <span className={`text-xs font-extrabold tabular-nums ${subtleText}`}>
                  Bench · Subs ({subs.length})
                </span>
                <span className="text-sm font-semibold leading-snug">
                  {subs.length > 0
                    ? subs.map((s) => s.name).join(' · ')
                    : 'All available players assigned to courts'}
                </span>
              </div>
            </section>

            {/* RIGHT 5 COLS: SQUAD READINESS & SEASON */}
            <aside className="col-span-5 space-y-4">
              <div className={`rounded-2xl border p-5 space-y-4 shadow-2xs ${cardSurface}`}>
                <h3 className="text-sm font-extrabold tracking-tight">Squad Readiness</h3>

                <HomeReadinessSegment
                  {...readinessProps}
                  showLineupToggle={false}
                  surface={isDarkMode ? 'dark' : 'light'}
                />

                <div className={`pt-3.5 border-t flex items-center justify-between gap-3 ${borderLineClass}`}>
                  <span className={`text-xs font-semibold leading-snug ${subtleText}`}>
                    {primaryAction.text}
                  </span>
                  {renderHeroPrimaryCta()}
                </div>
              </div>

              <div className={`rounded-2xl border p-5 shadow-2xs ${cardSurface}`}>
                <div className="flex items-start justify-between gap-3">
                  <button type="button" onClick={goSeasonHistory} className="text-left group space-y-0.5">
                    <div className={`text-xs font-bold flex items-center gap-1 ${subtleText}`}>
                      <span>Season Record</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                    <div className="text-3xl font-extrabold tracking-tight tabular-nums leading-none pt-1 group-hover:opacity-80 transition">
                      {seasonSummary}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={openResetConfirmModal}
                    aria-label="Reset teams for next week"
                    {...btnProps('destructive', 'sm', 'whitespace-nowrap shrink-0')}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Week</span>
                  </button>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </>
  );
}
