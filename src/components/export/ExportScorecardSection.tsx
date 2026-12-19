import { useEffect, useRef, useState } from 'react';
import type { MutableRefObject, TouchEvent } from 'react';
import type {
  AppTheme,
  Court,
  ExportMessageMode,
  ExportSubTab,
  MatchHistoryEntry,
  Player,
  Team,
  UiStyles
} from '../../types';
import { shareOrDownloadScorecardImage } from '../../utils/scorecardImage';
import {
  formatCourtMatchup,
  formatLoggedAttribution,
  isTeamInPracticeMode
} from '../../utils/teamHelpers';
import {
  PRACTICE_ROUND_SLOTS,
  computePracticeScorecardStats,
  formatPracticeRoundStamp,
  formatPracticeScheduleLine,
  formatRoundDuration,
  formatWarmupWindow,
  getPracticePoolByes,
  getPracticeRoundLabel,
  getPracticeRoundTimes,
  hasAssignedMatchplayPlayers
} from '../../utils/practicePools';
import { Check, ChevronRight, Info, Printer, RotateCcw, Share, Sparkles } from '../Icons';
import { InlineMeta } from '../InlineMeta';
import { MatchplayPrintSheetsModal } from './MatchplayPrintSheetsModal';

interface ExportScorecardSectionProps {
  activeTeam: Team;
  teams: Team[];
  doublesCourts: Court[];
  singlesCourts: Court[];
  subs: Player[];
  ourGames: number;
  oppGames: number;
  setExportSubTab: (tab: ExportSubTab) => void;
  setExportMessageMode: (mode: ExportMessageMode) => void;
  quickScoreRefs: MutableRefObject<Array<HTMLInputElement | null>>;
  handleQuickScoreInput: (courtId: string, side: 'our' | 'opp', value: string, flatIdx: number) => void;
  setActiveScorecardCourtId: (courtId: string | null) => void;
  isTeamLogged: boolean;
  activeLoggedMatch?: MatchHistoryEntry | null;
  currentUserUid?: string | null;
  logActiveTeamFromScorecard: () => void;
  clearPracticeScores: () => void;
  isWorkspaceOwner?: boolean;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function ExportScorecardSection({
  activeTeam,
  teams,
  doublesCourts,
  singlesCourts,
  subs,
  ourGames,
  oppGames,
  setExportSubTab,
  setExportMessageMode,
  quickScoreRefs,
  handleQuickScoreInput,
  setActiveScorecardCourtId,
  isTeamLogged,
  activeLoggedMatch,
  currentUserUid,
  logActiveTeamFromScorecard,
  clearPracticeScores,
  isWorkspaceOwner = true,
  showToast,
  isDarkMode,
  theme,
  ui
}: ExportScorecardSectionProps) {
  const m = activeTeam.matchInfo;
  const isPractice = isTeamInPracticeMode(activeTeam);
  const practiceHasAssignedLineup = isPractice && hasAssignedMatchplayPlayers(activeTeam);
  const practiceStats = isPractice ? computePracticeScorecardStats(activeTeam) : null;
  const practiceTimes = isPractice ? getPracticeRoundTimes(activeTeam) : null;
  const practiceHasPools = Boolean(
    isPractice &&
      practiceHasAssignedLineup &&
      practiceStats &&
      practiceStats.pools.length > 0 &&
      activeTeam.courts.some((c) => Boolean(c.poolName?.trim()))
  );

  const hasAnyScore = activeTeam.courts.some(
    (c) =>
      c.ourScore.trim().length > 0 ||
      c.oppScore.trim().length > 0 ||
      c.ourTb.trim().length > 0 ||
      c.oppTb.trim().length > 0
  );
  const {
    cardSurface,
    mutedSurface,
    inputSurface,
    subtleText,
    dividerClass,
    borderLineClass,
    btnProps
  } = ui;
  const loggedSummaryText = activeLoggedMatch
    ? formatLoggedAttribution(activeLoggedMatch, currentUserUid)
    : 'Logged';
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [isSheetsModalOpen, setIsSheetsModalOpen] = useState(false);
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('all');
  const groupStripRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const practicePoolNames = practiceHasPools && practiceStats ? practiceStats.pools.map((p) => p.poolName) : [];
  const activeGroupFilter =
    selectedGroupFilter === 'all' || practicePoolNames.includes(selectedGroupFilter)
      ? selectedGroupFilter
      : 'all';

  useEffect(() => {
    if (!practiceHasPools || practicePoolNames.length <= 1) return;
    const strip = groupStripRef.current;
    if (!strip) return;
    const activeTab = strip.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    if (activeTab && typeof activeTab.scrollIntoView === 'function') {
      activeTab.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [practiceHasPools, activeGroupFilter, practicePoolNames.length]);

  const handleScorecardTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (!practiceHasPools || practicePoolNames.length <= 1 || e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-swipe-ignore="true"], input, textarea, select, [contenteditable="true"]')) {
      swipeStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  };

  const handleScorecardTouchEnd = (e: TouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || !practiceHasPools || practicePoolNames.length <= 1 || e.changedTouches.length === 0) {
      return;
    }
    if (typeof window !== 'undefined' && window.getSelection()?.toString()) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const dt = Date.now() - start.time;
    if (dt > 750 || Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.35) {
      return;
    }
    const allFilters = ['all', ...practicePoolNames];
    const currentIdx = Math.max(0, allFilters.indexOf(activeGroupFilter));
    if (dx < 0 && currentIdx < allFilters.length - 1) {
      setSelectedGroupFilter(allFilters[currentIdx + 1]);
    } else if (dx > 0 && currentIdx > 0) {
      setSelectedGroupFilter(allFilters[currentIdx - 1]);
    }
  };

  const handleScorecardTouchCancel = () => {
    swipeStartRef.current = null;
  };

  let flatQuickScoreIdx = 0;

  const handleShareScorecardImage = async () => {
    if (isExportingImage) return;
    setIsExportingImage(true);
    try {
      const outcome = await shareOrDownloadScorecardImage({
        team: activeTeam,
        doublesCourts,
        singlesCourts,
        subs,
        ourGames,
        oppGames,
        theme
      });
      if (outcome === 'downloaded') {
        showToast('Scorecard image saved');
      }
    } catch {
      showToast('Could not create scorecard image');
    } finally {
      setIsExportingImage(false);
    }
  };

  const renderCourtScoreRow = (c: Court, customLabel?: string) => {
    const matchup = formatCourtMatchup(activeTeam, c, 'Open');
    const oppNames = (c.oppNames || []).filter(Boolean);
    const oVal = parseInt(c.ourScore, 10);
    const aVal = parseInt(c.oppScore, 10);
    const weWon = !Number.isNaN(oVal) && !Number.isNaN(aVal) && oVal > aVal;
    const sideBWon =
      matchup.isHeadToHead && !Number.isNaN(oVal) && !Number.isNaN(aVal) && aVal > oVal;
    const hasTb = Boolean(c.ourTb || c.oppTb);
    const ourInputIdx = flatQuickScoreIdx++;
    const oppInputIdx = flatQuickScoreIdx++;
    const displayLabel = customLabel || c.label;

    const openDrawer = () => {
      setActiveScorecardCourtId(c.id);
    };

    const isCourtScored = Boolean(c.ourScore.trim() && c.oppScore.trim());

    return (
      <div
        key={c.id}
        className="px-4 md:px-6 phone-landscape:px-3 xl:px-8 py-3.5 phone-landscape:py-2 flex items-center justify-between gap-3 phone-landscape:gap-2"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            aria-hidden="true"
            className={`w-1 self-stretch min-h-[34px] rounded-full shrink-0 transition-colors ${
              c.isDefaulted
                ? isDarkMode
                  ? 'bg-rose-400/70'
                  : 'bg-rose-400'
                : isCourtScored
                  ? isDarkMode
                    ? 'bg-emerald-400'
                    : 'bg-emerald-500'
                  : isDarkMode
                    ? 'bg-slate-700'
                    : 'bg-slate-200'
            }`}
          />
          <button
            type="button"
            onClick={openDrawer}
            aria-label={
              matchup.isHeadToHead
                ? `Edit score and tiebreak for ${displayLabel}`
                : `Edit opponents and tiebreak for ${displayLabel}`
            }
            className="group min-w-0 flex-1 text-left space-y-1 phone-landscape:space-y-0.5 rounded-xl -my-1 -ml-1.5 px-1.5 py-1 hover:bg-slate-500/5 active:bg-slate-500/10 transition"
          >
            <div className={`inline-flex items-center gap-1 text-xs phone-landscape:text-[11px] font-extrabold uppercase tracking-wide ${subtleText}`}>
              <span>{displayLabel}</span>
              <ChevronRight className="w-3.5 h-3.5 opacity-60 transition-transform group-hover:translate-x-0.5 shrink-0" />
            </div>
          <div className="space-y-0.5 md:space-y-0 md:flex md:items-baseline md:gap-1.5 md:flex-wrap">
            <span
              className={`text-sm md:text-[15px] phone-landscape:text-[13px] font-extrabold break-words leading-snug ${
                c.isDefaulted ? 'text-rose-600 dark:text-rose-400' : ''
              }`}
            >
              {c.isDefaulted ? 'Defaulted' : matchup.sideAText}
            </span>
          </div>
          <div className={`text-xs phone-landscape:text-[11px] font-medium break-words leading-snug ${subtleText}`}>
            {c.isDefaulted
              ? oppNames.length > 0
                ? `vs ${oppNames.join(' / ')}`
                : 'Tap to enter default score or restore'
              : matchup.isHeadToHead
                ? `vs ${matchup.sideBText}`
                : `vs ${oppNames.join(' / ') || 'Tap to add opponent'}`}
          </div>
          </button>
        </div>

        <div className="flex flex-col items-center gap-1 shrink-0">
          <div className="flex items-center gap-1.5 phone-landscape:gap-1">
            <input
              ref={(el) => {
                quickScoreRefs.current[ourInputIdx] = el;
              }}
              type="text"
              inputMode="numeric"
              maxLength={2}
              placeholder="–"
              aria-label={
                matchup.isHeadToHead
                  ? `Side A score for ${displayLabel}`
                  : `${activeTeam.name} score for ${displayLabel}`
              }
              value={c.ourScore}
              onChange={(e) => handleQuickScoreInput(c.id, 'our', e.target.value, ourInputIdx)}
              className={`w-11 h-11 phone-landscape:w-9 phone-landscape:h-9 rounded-xl border text-center text-base phone-landscape:text-sm font-black tabular-nums ${
                weWon
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  : inputSurface
              }`}
            />
            <span className="text-slate-400 font-bold" aria-hidden="true">-</span>
            <input
              ref={(el) => {
                quickScoreRefs.current[oppInputIdx] = el;
              }}
              type="text"
              inputMode="numeric"
              maxLength={2}
              placeholder="–"
              aria-label={
                matchup.isHeadToHead
                  ? `Side B score for ${displayLabel}`
                  : `Opponent score for ${displayLabel}`
              }
              value={c.oppScore}
              onChange={(e) => handleQuickScoreInput(c.id, 'opp', e.target.value, oppInputIdx)}
              className={`w-11 h-11 phone-landscape:w-9 phone-landscape:h-9 rounded-xl border text-center text-base phone-landscape:text-sm font-black tabular-nums ${
                sideBWon
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  : inputSurface
              }`}
            />
          </div>
          {hasTb && (
            <button
              type="button"
              onClick={openDrawer}
              className={`text-[11px] font-bold tabular-nums hover:underline ${subtleText}`}
            >
              TB {c.ourTb || '0'}-{c.oppTb || '0'}
            </button>
          )}
        </div>
      </div>
    );
  };

  if (!isPractice && (m.homeAway || 'Home') === 'Away') {
    return (
      <div className="lg:flex-1 flex items-center justify-center lg:p-8">
        <section className={`max-w-lg w-full rounded-2xl border shadow-sm p-6 text-center space-y-3 ${cardSurface}`}>
          {teams.length > 1 && (
            <div className={`pb-2 border-b text-center ${borderLineClass}`}>
              <div className="text-sm font-extrabold break-words">{activeTeam.name}</div>
              <div className={`text-xs font-semibold ${subtleText}`}>Away Match</div>
            </div>
          )}

          <div className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center ${mutedSurface}`}>
            <Info className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-extrabold">Scorecard Only for Home Matches</h2>
            <p className={`text-sm max-w-xs mx-auto leading-relaxed ${subtleText}`}>
              {isWorkspaceOwner
                ? 'Only Home captains record game scores. Log the match result below or send Coach Text.'
                : 'Only Home captains record game scores. Log the match result below or view History.'}
            </p>
            {isTeamLogged && (
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-extrabold ${
                  isDarkMode
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{loggedSummaryText}</span>
              </div>
            )}
          </div>
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
            {!isTeamLogged && (
              <button
                type="button"
                onClick={logActiveTeamFromScorecard}
                {...btnProps('primary', 'md')}
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>Log Match Result</span>
              </button>
            )}
            {isWorkspaceOwner ? (
              <button
                type="button"
                onClick={() => {
                  setExportSubTab('messages');
                  setExportMessageMode('coach');
                }}
                {...btnProps('secondary', 'md')}
              >
                View Coach Text
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setExportSubTab('history')}
                {...btnProps('secondary', 'md')}
              >
                View History
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div
      className={`lg:flex-1 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none overflow-hidden phone-landscape:overflow-clip grid grid-cols-1 phone-landscape:grid-cols-12 lg:grid-cols-12 ${cardSurface} ${
        isDarkMode ? 'lg:bg-surface-dark-deep' : 'lg:bg-white'
      }`}
    >
      {/* RIGHT COLS: BROADCAST DESK / STICKY SCOREBOARD TOWER */}
      <aside
        className={`phone-landscape:col-span-5 phone-landscape:order-2 phone-landscape:border-l lg:col-span-4 lg:order-2 lg:border-l flex flex-col justify-between ${
          isDarkMode
            ? 'phone-landscape:bg-surface-dark/85 phone-landscape:border-slate-800 lg:bg-surface-dark lg:border-slate-800 lg:text-white'
            : 'phone-landscape:bg-surface-muted-light phone-landscape:border-slate-200 lg:bg-surface-muted-light lg:border-slate-200 lg:text-slate-900'
        }`}
      >
        <div className="flex-1 phone-landscape:flex-none phone-landscape:sticky phone-landscape:top-0 flex flex-col justify-between phone-landscape:justify-start">
          {/* Top Action Bar (hidden on mobile portrait in Matchplay where the compact header hosts Sheets & Share inline) */}
          <div
            className={`${
              isPractice ? 'hidden phone-landscape:flex lg:flex' : 'flex'
            } px-4 md:px-6 phone-landscape:px-3 py-2.5 phone-landscape:py-2 lg:py-4 border-b items-center justify-between gap-2 shrink-0 ${borderLineClass} ${
              isDarkMode
                ? 'bg-surface-dark-elevated/60 lg:bg-transparent lg:border-white/10'
                : 'bg-surface-subtle-light lg:bg-transparent lg:border-slate-200'
            }`}
          >
            <span
              className={`text-xs phone-landscape:text-[11px] font-extrabold uppercase tracking-[0.1em] lg:tracking-[0.12em] truncate ${subtleText}`}
            >
              <span className="lg:hidden phone-landscape:hidden">
                Tap any court for opponents &amp; tiebreaks
              </span>
              <span className="hidden phone-landscape:inline lg:hidden">Scoreboard</span>
              <span className="hidden lg:inline">{isPractice ? 'Matchplay' : 'Scorecard'}</span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {isPractice && (
                <button
                  type="button"
                  onClick={() => setIsSheetsModalOpen(true)}
                  {...btnProps('secondary', 'sm', 'shrink-0 whitespace-nowrap phone-landscape:min-h-[30px] phone-landscape:px-2.5')}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Sheets</span>
                </button>
              )}
              <button
                type="button"
                disabled={isExportingImage}
                onClick={handleShareScorecardImage}
                {...btnProps('secondary', 'sm', 'shrink-0 whitespace-nowrap phone-landscape:min-h-[30px] phone-landscape:px-2.5')}
              >
                <Share className="w-3.5 h-3.5" />
                <span className="phone-landscape:hidden">
                  {isExportingImage ? 'Saving...' : isPractice ? 'Share' : 'Share Image'}
                </span>
                <span className="hidden phone-landscape:inline">{isExportingImage ? 'Saving...' : 'Share'}</span>
              </button>
            </div>
          </div>

          {/* Big Tournament Scoreboard Readout */}
          {isPractice && practiceStats && practiceTimes ? (
            <>
              {/* Clean Mobile Portrait Header (single unified block, no counters) */}
              <div
                className={`lg:hidden phone-landscape:hidden border-b px-4 py-3.5 space-y-2 ${borderLineClass} ${mutedSurface}`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 pt-0.5">
                    <div className="text-base font-black leading-tight break-words">
                      {(m.opponent || '').trim() || activeTeam.name || 'Club Matchplay'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsSheetsModalOpen(true)}
                      {...btnProps('secondary', 'sm', 'shrink-0 whitespace-nowrap')}
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Sheets</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExportingImage}
                      onClick={handleShareScorecardImage}
                      {...btnProps('secondary', 'sm', 'shrink-0 whitespace-nowrap')}
                    >
                      <Share className="w-3.5 h-3.5" />
                      <span>{isExportingImage ? 'Saving...' : 'Share'}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1 tabular-nums">
                  <InlineMeta
                    parts={[m.date || 'Matchplay', m.location.trim(), practiceTimes.timeWindow]}
                    className={`text-xs font-medium leading-snug ${subtleText}`}
                  />
                  <InlineMeta
                    parts={[formatPracticeScheduleLine(activeTeam)]}
                    className={`text-xs font-bold leading-snug ${
                      isDarkMode ? 'text-slate-200' : 'text-slate-700'
                    }`}
                  />
                </div>
              </div>

              {/* Desktop & Phone-Landscape Session Sidebar */}
              <div
                className="hidden phone-landscape:block lg:block px-4 md:px-6 phone-landscape:px-3 py-5 phone-landscape:py-3.5 lg:py-8 text-center space-y-3 lg:space-y-4"
              >
                <div className="space-y-1">
                  <div className="text-base lg:text-lg font-black leading-snug break-words">
                    {(m.opponent || '').trim() || activeTeam.name || 'Club Matchplay'}
                  </div>
                  <InlineMeta
                    parts={[m.date || 'Matchplay', m.location.trim(), practiceTimes.timeWindow]}
                    align="center"
                    className={`text-xs phone-landscape:text-[11px] font-medium leading-snug tabular-nums ${subtleText}`}
                  />
                </div>

                <div
                  className={`rounded-xl border overflow-hidden divide-y ${dividerClass} ${
                    isDarkMode
                      ? 'bg-surface-dark-deep/70 border-slate-800'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-extrabold uppercase tracking-wider ${subtleText}`}>
                      Warmup
                    </span>
                    <span className="text-xs font-black tabular-nums">
                      {formatWarmupWindow(practiceTimes.warmup) || '—'}
                    </span>
                  </div>
                  <div className={`grid grid-cols-2 divide-x ${dividerClass}`}>
                    <div className="px-2.5 py-2 text-center">
                      <div className={`text-[10px] font-extrabold uppercase tracking-wider ${subtleText}`}>
                        Rounds
                      </div>
                      <div className="text-xs font-black tabular-nums mt-0.5">
                        {practiceTimes.roundCount}
                      </div>
                    </div>
                    <div className="px-2.5 py-2 text-center">
                      <div className={`text-[10px] font-extrabold uppercase tracking-wider ${subtleText}`}>
                        Each Round
                      </div>
                      <div className="text-xs font-black tabular-nums mt-0.5">
                        {formatRoundDuration(practiceTimes.roundDurationMinutes)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div
              className={`border-b phone-landscape:border-b-0 lg:border-b-0 px-4 md:px-6 phone-landscape:px-3 py-4 md:py-5 phone-landscape:py-3.5 lg:py-10 text-center space-y-2 phone-landscape:space-y-1.5 lg:space-y-4 ${mutedSurface} phone-landscape:bg-transparent lg:bg-transparent`}
            >
              <div className={`text-xs phone-landscape:text-[10px] font-extrabold uppercase tracking-[0.14em] ${subtleText}`}>
                Total Games Won
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] phone-landscape:flex phone-landscape:flex-col phone-landscape:gap-0.5 items-center gap-2 text-sm phone-landscape:text-xs font-extrabold leading-snug phone-landscape:leading-tight">
                <span className="break-words text-right phone-landscape:text-center">{activeTeam.name || 'My JTT Team'}</span>
                <span className={`text-xs phone-landscape:text-[10px] font-bold phone-landscape:uppercase ${subtleText}`}>vs</span>
                <span className="break-words text-left phone-landscape:text-center">
                  {m.opponent.trim() || 'Opponent'}
                </span>
              </div>

              <div className="flex items-center justify-center gap-3 text-3xl md:text-4xl phone-landscape:text-4xl lg:text-6xl font-black leading-none pt-1 phone-landscape:pt-0.5 tabular-nums">
                <span
                  className={
                    ourGames > oppGames
                      ? isDarkMode
                        ? 'text-lime-400'
                        : 'text-emerald-700'
                      : isDarkMode
                        ? 'text-white'
                        : 'text-brand-navy'
                  }
                >
                  {ourGames}
                </span>
                <span className="text-slate-400 font-bold" aria-hidden="true">-</span>
                <span
                  className={
                    oppGames > ourGames
                      ? isDarkMode
                        ? 'text-lime-400'
                        : 'text-emerald-700'
                      : isDarkMode
                        ? 'text-white'
                        : 'text-brand-navy'
                  }
                >
                  {oppGames}
                </span>
              </div>

              <InlineMeta
                parts={[m.date || 'Match Day', m.location.trim() || '—']}
                align="center"
                className={`pt-1 phone-landscape:pt-0.5 text-xs phone-landscape:text-[11px] font-medium tabular-nums ${subtleText}`}
              />
            </div>
          )}

          {/* Desktop & Phone Landscape Log Controls */}
          <div
            className={`hidden phone-landscape:flex lg:flex items-center gap-2 lg:gap-3 shrink-0 mt-auto phone-landscape:mt-0 px-6 phone-landscape:px-3 py-4 phone-landscape:py-2.5 border-t justify-between ${
              isDarkMode ? 'border-white/10' : 'border-slate-200'
            }`}
          >
            {isPractice ? (
              <>
                <div
                  className={`min-w-0 flex items-center gap-1.5 text-xs font-extrabold ${
                    isDarkMode ? 'text-teal-300' : 'text-teal-700'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Matchplay · Not logged to JTT</span>
                </div>
                <button
                  type="button"
                  disabled={!hasAnyScore}
                  onClick={clearPracticeScores}
                  {...btnProps(
                    'secondary',
                    'sm',
                    'shrink-0 whitespace-nowrap disabled:opacity-45 phone-landscape:min-h-[30px] phone-landscape:px-2.5'
                  )}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </>
            ) : isTeamLogged ? (
              <>
                <div
                  className={`min-w-0 flex items-center gap-1.5 text-xs font-extrabold ${
                    isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
                  }`}
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span className="truncate">{loggedSummaryText}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setExportSubTab('history')}
                  {...btnProps('secondary', 'sm', 'shrink-0')}
                >
                  History
                </button>
              </>
            ) : (
              <>
                <span
                  className={`text-xs phone-landscape:text-[11px] font-semibold leading-snug ${
                    isDarkMode ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  Done scoring?
                </span>
                <button
                  type="button"
                  onClick={logActiveTeamFromScorecard}
                  {...btnProps('primary', 'sm', 'shrink-0 whitespace-nowrap phone-landscape:min-h-[30px] phone-landscape:px-2.5')}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Log Match</span>
                </button>
              </>
            )}
          </div>
        </div>
      </aside>

      {/* LEFT COLS: COURT SCORING SHEET */}
      <section
        onTouchStart={handleScorecardTouchStart}
        onTouchEnd={handleScorecardTouchEnd}
        onTouchCancel={handleScorecardTouchCancel}
        className="phone-landscape:col-span-7 phone-landscape:order-1 lg:col-span-8 lg:order-1 flex flex-col min-w-0"
      >
        {isPractice ? (
          <div className={`border-b shrink-0 ${borderLineClass}`}>
            <div className="px-4 md:px-6 xl:px-8 py-2.5 flex items-center justify-between gap-2">
              <h2 className="text-sm font-black tracking-tight">Group Scores</h2>
              <span className={`text-xs font-semibold shrink-0 ${subtleText}`}>
                Tap match for tiebreaks
              </span>
            </div>
            {practiceHasPools && practicePoolNames.length > 1 && (
              <div className="relative px-4 md:px-6 xl:px-8" data-swipe-ignore="true">
                <div
                  ref={groupStripRef}
                  role="tablist"
                  aria-label="Filter scorecard by group"
                  className="flex items-center gap-4 overflow-x-auto no-scrollbar pr-8"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeGroupFilter === 'all'}
                    onClick={() => setSelectedGroupFilter('all')}
                    className={`relative py-2 text-xs font-extrabold whitespace-nowrap shrink-0 transition ${
                      activeGroupFilter === 'all'
                        ? ''
                        : isDarkMode
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-500 hover:text-slate-900'
                    }`}
                    style={
                      activeGroupFilter === 'all'
                        ? { color: isDarkMode ? theme.accent400 : theme.dark900 }
                        : undefined
                    }
                  >
                    All Groups
                    {activeGroupFilter === 'all' && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full"
                        style={{ backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }}
                      />
                    )}
                  </button>
                  {practicePoolNames.map((groupName) => {
                    const display = groupName.replace(/^Pool\s+/i, 'Group ');
                    const active = activeGroupFilter === groupName;
                    return (
                      <button
                        key={groupName}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSelectedGroupFilter(groupName)}
                        className={`relative py-2 text-xs font-extrabold whitespace-nowrap shrink-0 transition ${
                          active
                            ? ''
                            : isDarkMode
                              ? 'text-slate-400 hover:text-slate-200'
                              : 'text-slate-500 hover:text-slate-900'
                        }`}
                        style={
                          active
                            ? { color: isDarkMode ? theme.accent400 : theme.dark900 }
                            : undefined
                        }
                      >
                        {display}
                        {active && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full"
                            style={{ backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute right-0 top-0 bottom-0 w-10 bg-gradient-to-l ${
                    isDarkMode ? 'from-surface-dark lg:from-surface-dark-deep' : 'from-white'
                  } to-transparent`}
                />
              </div>
            )}
          </div>
        ) : (
          <div className={`hidden lg:flex px-6 xl:px-8 py-4 border-b items-center justify-between gap-2 shrink-0 ${borderLineClass}`}>
            <h2 className="text-sm font-black tracking-tight">Court Scores</h2>
            <span className={`text-xs font-semibold ${subtleText}`}>
              Click any court to add opponent names or tiebreaks
            </span>
          </div>
        )}

        <div className={`flex-1 divide-y ${dividerClass}`}>
          {isPractice && !practiceHasAssignedLineup ? (
            <div className="px-6 py-12 text-center space-y-2">
              <p className="text-sm font-extrabold">No matches built yet</p>
              <p className={`text-xs font-medium max-w-sm mx-auto leading-relaxed ${subtleText}`}>
                Finish roll call and set your groups on the Lineup tab to generate the order of play and scorecard.
              </p>
            </div>
          ) : isPractice && practiceStats ? (
            practiceHasPools ? (
              <>
                {practiceStats.pools
                  .filter((pool) => activeGroupFilter === 'all' || pool.poolName === activeGroupFilter)
                  .map((pool) => {
                  const poolCourtsOrdered = PRACTICE_ROUND_SLOTS.flatMap(
                    (slot) => pool.courtsByRound[slot] || []
                  );
                  if (poolCourtsOrdered.length === 0) return null;
                  const poolHeading =
                    pool.courtLabels.length > 0
                      ? `${pool.poolName} · ${pool.courtLabels.join(' & ')}`
                      : pool.poolName;
                  const poolHasScores = pool.completedMatches > 0;

                  return (
                    <div key={pool.poolName}>
                      <div
                        className={`px-4 md:px-6 phone-landscape:px-3 xl:px-8 py-2.5 phone-landscape:py-1.5 border-b text-xs phone-landscape:text-[11px] font-extrabold uppercase tracking-[0.12em] ${borderLineClass} ${subtleText} ${mutedSurface}`}
                      >
                        <span className="truncate block">{poolHeading}</span>
                      </div>

                      <div className={`divide-y ${dividerClass}`}>
                        {PRACTICE_ROUND_SLOTS.map((slot) => {
                          const roundCourts = pool.courtsByRound[slot] || [];
                          if (roundCourts.length === 0) return null;
                          const roundByes = pool.byesByRound[slot] || [];
                          const roundLabel = getPracticeRoundLabel(slot);

                          return (
                            <div key={`${pool.poolName}-${slot}`}>
                              {roundCourts.map((c) => {
                                const stamp = formatPracticeRoundStamp(activeTeam, slot, c);
                                const rowLabel =
                                  roundCourts.length > 1
                                    ? `${stamp} · ${c.label}`
                                    : stamp;
                                return renderCourtScoreRow(c, rowLabel);
                              })}
                              {roundByes.length > 0 && (
                                <div
                                  className={`px-4 md:px-6 phone-landscape:px-3 xl:px-8 pb-2.5 -mt-1 text-xs font-semibold ${subtleText}`}
                                >
                                  Bye ({roundLabel}): {roundByes.map((b) => b.name).join(', ')}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {pool.standings.length > 0 && (
                        <div
                          className={`px-4 md:px-6 phone-landscape:px-3 xl:px-8 py-2.5 border-t ${borderLineClass} ${
                            isDarkMode ? 'bg-white/[0.02]' : 'bg-slate-50/75'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className={`text-[10px] font-extrabold uppercase tracking-[0.12em] ${subtleText}`}>
                              {poolHasScores ? `${pool.poolName} Standings` : `${pool.poolName} Players`}
                            </span>
                            {poolHasScores && (
                              <span className={`text-[10px] font-bold uppercase tracking-wider ${subtleText}`}>
                                Matches · Games
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                            {pool.standings.map((row, idx) => (
                              <div
                                key={row.playerId}
                                className="flex items-center justify-between gap-2 text-xs py-0.5"
                              >
                                <span className="truncate font-bold">
                                  {poolHasScores && (
                                    <span className={`mr-1.5 tabular-nums ${subtleText}`}>
                                      {idx + 1}.
                                    </span>
                                  )}
                                  {row.name}
                                </span>
                                <span className="tabular-nums shrink-0 font-extrabold">
                                  <span className={`font-semibold ${subtleText}`}>
                                    {row.matchesCompleted}/{row.scheduledMatches}
                                  </span>
                                  {poolHasScores && (
                                    <>
                                      <span className={`mx-1.5 ${subtleText}`}>·</span>
                                      <span
                                        className={
                                          idx === 0 && row.gamesWon > 0
                                            ? isDarkMode
                                              ? 'text-lime-400'
                                              : 'text-emerald-700'
                                            : ''
                                        }
                                      >
                                        {row.gamesWon}G
                                      </span>
                                    </>
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {activeGroupFilter === 'all' && (() => {
                  const unpooledCourts = activeTeam.courts.filter((c) => !c.poolName?.trim());
                  if (unpooledCourts.length === 0) return null;
                  return (
                    <div>
                      <div
                        className={`px-4 md:px-6 phone-landscape:px-3 xl:px-8 py-2.5 phone-landscape:py-1.5 border-b text-xs phone-landscape:text-[11px] font-extrabold uppercase tracking-[0.12em] ${borderLineClass} ${subtleText} ${mutedSurface}`}
                      >
                        Open Courts
                      </div>
                      <div className={`divide-y ${dividerClass}`}>
                        {PRACTICE_ROUND_SLOTS.flatMap((slot) =>
                          unpooledCourts.filter((c) => c.timeSlot === slot)
                        ).map((c) =>
                          renderCourtScoreRow(
                            c,
                            `${formatPracticeRoundStamp(activeTeam, c.timeSlot, c)} · ${c.label}`
                          )
                        )}
                      </div>
                    </div>
                  );
                })()}
              </>
            ) : (
              PRACTICE_ROUND_SLOTS.map((slot) => {
                const slotCourts = activeTeam.courts.filter((c) => c.timeSlot === slot);
                if (slotCourts.length === 0) return null;
                const stamp = formatPracticeRoundStamp(activeTeam, slot, slotCourts[0]);
                const roundByes: string[] = [];
                practiceStats.pools.forEach((pool) => {
                  const byes = getPracticePoolByes(activeTeam, pool.poolName, slot);
                  byes.forEach((b) => roundByes.push(`${b.name} (${pool.poolName})`));
                });
                return (
                  <div key={slot}>
                    <div
                      className={`px-4 md:px-6 phone-landscape:px-3 xl:px-8 py-2.5 phone-landscape:py-1.5 border-b text-xs phone-landscape:text-[11px] font-extrabold uppercase tracking-[0.12em] ${borderLineClass} ${subtleText} ${mutedSurface}`}
                    >
                      <span>{stamp}</span>
                    </div>
                    <div className={`divide-y ${dividerClass}`}>
                      {slotCourts.map((c) =>
                        renderCourtScoreRow(
                          c,
                          c.poolName?.trim() ? `${c.poolName.trim()} · ${c.label}` : c.label
                        )
                      )}
                    </div>
                    {roundByes.length > 0 && (
                      <div
                        className={`px-4 md:px-6 phone-landscape:px-3 xl:px-8 py-2 border-t text-xs font-semibold ${borderLineClass} ${subtleText}`}
                      >
                        Byes: {roundByes.join(', ')}
                      </div>
                    )}
                  </div>
                );
              })
            )
          ) : (
            [
              { title: `${m.doublesTime || 'Time TBD'} · Doubles`, courts: doublesCourts },
              { title: `${m.singlesTime || 'Time TBD'} · Singles`, courts: singlesCourts }
            ]
              .filter((sec) => sec.courts.length > 0)
              .map((sec) => (
                <div key={sec.title}>
                  <div
                    className={`px-4 md:px-6 phone-landscape:px-3 xl:px-8 py-2.5 phone-landscape:py-1.5 border-b text-xs phone-landscape:text-[11px] font-extrabold uppercase tracking-[0.12em] ${borderLineClass} ${subtleText} ${mutedSurface}`}
                  >
                    {sec.title}
                  </div>
                  <div className={`divide-y ${dividerClass}`}>
                    {sec.courts.map((c) => renderCourtScoreRow(c))}
                  </div>
                </div>
              ))
          )}
        </div>

        {subs.length > 0 && (
          <div className={`mt-auto px-4 md:px-6 xl:px-8 py-3.5 border-t text-xs leading-relaxed ${borderLineClass} ${mutedSurface}`}>
            <span className="font-extrabold">{isPractice ? 'Bench / Rotating:' : 'Matchplay / Subs:'}</span>{' '}
            {subs.map((s) => s.name).join(' · ')}
          </div>
        )}

        {/* Mobile & Tablet Portrait Bottom Log Action (< lg, hidden in phone-landscape since Scoreboard panel hosts it) */}
        <div
          className={`lg:hidden phone-landscape:hidden px-4 md:px-6 py-3 border-t flex items-center justify-between gap-2.5 ${borderLineClass} ${
            isDarkMode ? 'bg-surface-dark-elevated/60' : 'bg-surface-subtle-light'
          }`}
        >
          {isPractice ? (
            <>
              <div
                className={`min-w-0 flex items-center gap-1.5 text-xs sm:text-sm font-bold ${
                  isDarkMode ? 'text-teal-300' : 'text-teal-700'
                }`}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span className="truncate">Matchplay · Not logged to JTT</span>
              </div>
              <button
                type="button"
                disabled={!hasAnyScore}
                onClick={clearPracticeScores}
                {...btnProps('secondary', 'sm', 'shrink-0 whitespace-nowrap disabled:opacity-45')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Scores</span>
              </button>
            </>
          ) : isTeamLogged ? (
            <>
              <div className="min-w-0 flex items-center gap-1.5 text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400">
                <Check className="w-4 h-4 shrink-0" />
                <span className="leading-snug tabular-nums">
                  {activeLoggedMatch ? loggedSummaryText : 'Match logged to History'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExportSubTab('history')}
                {...btnProps('secondary', 'sm', 'shrink-0')}
              >
                View History
              </button>
            </>
          ) : (
            <>
              <span className={`text-sm font-bold leading-snug ${subtleText}`}>
                Done scoring? Save to Season History
              </span>
              <button
                type="button"
                onClick={logActiveTeamFromScorecard}
                {...btnProps('primary', 'sm', 'shrink-0 whitespace-nowrap')}
              >
                <Check className="w-3.5 h-3.5" />
                <span>Log Match</span>
              </button>
            </>
          )}
        </div>
      </section>

      {isPractice && isSheetsModalOpen && (
        <MatchplayPrintSheetsModal
          activeTeam={activeTeam}
          subs={subs}
          initialGroupFilter={activeGroupFilter}
          onClose={() => setIsSheetsModalOpen(false)}
          showToast={showToast}
          isDarkMode={isDarkMode}
          ui={ui}
        />
      )}
    </div>
  );
}
