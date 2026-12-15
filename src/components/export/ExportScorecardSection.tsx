import { useState } from 'react';
import type { MutableRefObject } from 'react';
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
  PRACTICE_WARMUP_SUMMARY,
  computePracticeScorecardStats,
  formatCompactClock,
  formatPracticeRoundStamp,
  formatWarmupWindow,
  getPracticePoolByes,
  getPracticeRoundLabel,
  getPracticeRoundTimes
} from '../../utils/practicePools';
import { Check, Info, RotateCcw, Share, Sparkles } from '../Icons';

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
  const practiceStats = isPractice ? computePracticeScorecardStats(activeTeam) : null;
  const practiceTimes = isPractice ? getPracticeRoundTimes(activeTeam) : null;
  const practiceHasPools = Boolean(
    isPractice &&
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

    return (
      <div
        key={c.id}
        className="px-4 md:px-6 phone-landscape:px-3 xl:px-8 py-3.5 phone-landscape:py-2 flex items-center justify-between gap-3 phone-landscape:gap-2"
      >
        <button
          type="button"
          onClick={openDrawer}
          aria-label={
            matchup.isHeadToHead
              ? `Edit score and tiebreak for ${displayLabel}`
              : `Edit opponents and tiebreak for ${displayLabel}`
          }
          className="min-w-0 flex-1 text-left space-y-1 phone-landscape:space-y-0.5 rounded-xl -my-1 -ml-1.5 px-1.5 py-1 hover:bg-slate-500/5 active:bg-slate-500/10 transition"
        >
          <div className={`text-xs phone-landscape:text-[11px] font-extrabold uppercase tracking-wide ${subtleText}`}>
            {displayLabel}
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
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${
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
        isDarkMode ? 'lg:bg-[#0B1424]' : 'lg:bg-white'
      }`}
    >
      {/* RIGHT COLS: BROADCAST DESK / STICKY SCOREBOARD TOWER */}
      <aside
        className={`phone-landscape:col-span-5 phone-landscape:order-2 phone-landscape:border-l lg:col-span-4 lg:order-2 lg:border-l flex flex-col justify-between ${
          isDarkMode
            ? 'phone-landscape:bg-[#0F1B2E]/85 phone-landscape:border-slate-800 lg:bg-[#0F1B2E] lg:border-slate-800 lg:text-white'
            : 'phone-landscape:bg-[#F4F6FA] phone-landscape:border-slate-200 lg:bg-[#F4F6FA] lg:border-slate-200 lg:text-slate-900'
        }`}
      >
        <div className="flex-1 phone-landscape:flex-none phone-landscape:sticky phone-landscape:top-0 flex flex-col justify-between phone-landscape:justify-start">
          {/* Top Action Bar */}
          <div
            className={`px-4 md:px-6 phone-landscape:px-3 py-2.5 phone-landscape:py-2 lg:py-4 border-b flex items-center justify-between gap-2 shrink-0 ${borderLineClass} ${
              isDarkMode
                ? 'bg-[#132238]/60 lg:bg-transparent lg:border-white/10'
                : 'bg-[#F8FAFC] lg:bg-transparent lg:border-slate-200'
            }`}
          >
            <span
              className={`text-xs phone-landscape:text-[11px] font-semibold phone-landscape:font-extrabold phone-landscape:uppercase phone-landscape:tracking-[0.1em] lg:font-extrabold lg:uppercase lg:tracking-[0.12em] truncate ${subtleText}`}
            >
              <span className="lg:hidden phone-landscape:hidden">
                {isPractice ? 'Tap any court for tiebreaks' : 'Tap any court for opponents & tiebreaks'}
              </span>
              <span className="hidden phone-landscape:inline lg:hidden">Scoreboard</span>
              <span className="hidden lg:inline">{isPractice ? 'Matchplay Tracker' : 'Broadcast Desk'}</span>
            </span>
            <button
              type="button"
              disabled={isExportingImage}
              onClick={handleShareScorecardImage}
              {...btnProps('secondary', 'sm', 'shrink-0 whitespace-nowrap phone-landscape:min-h-[30px] phone-landscape:px-2.5')}
            >
              <Share className="w-3.5 h-3.5" />
              <span className="phone-landscape:hidden">{isExportingImage ? 'Creating...' : 'Share Image'}</span>
              <span className="hidden phone-landscape:inline">{isExportingImage ? 'Saving...' : 'Share'}</span>
            </button>
          </div>

          {/* Big Tournament Scoreboard Readout */}
          {isPractice && practiceStats && practiceTimes ? (
            <div
              className={`border-b phone-landscape:border-b-0 lg:border-b-0 px-4 md:px-6 phone-landscape:px-3 py-4 md:py-5 phone-landscape:py-3.5 lg:py-8 text-center space-y-2.5 lg:space-y-4 ${mutedSurface} phone-landscape:bg-transparent lg:bg-transparent`}
            >
              <div className={`text-xs phone-landscape:text-[10px] font-extrabold uppercase tracking-[0.14em] ${subtleText}`}>
                3-Round Matchplay
              </div>

              <div className="text-sm md:text-base font-black leading-snug break-words">
                {(m.opponent || '').trim() || activeTeam.name || 'Club Practice'}
              </div>

              <div className="space-y-0.5 pt-0.5">
                <div className="flex items-baseline justify-center gap-1.5 leading-none tabular-nums">
                  <span
                    className={`text-3xl md:text-4xl lg:text-5xl font-black ${
                      practiceStats.totalMatches > 0 &&
                      practiceStats.completedMatches === practiceStats.totalMatches
                        ? isDarkMode
                          ? 'text-lime-400'
                          : 'text-emerald-700'
                        : isDarkMode
                          ? 'text-white'
                          : 'text-[#0B192C]'
                    }`}
                  >
                    {practiceStats.completedMatches}
                  </span>
                  <span className="text-lg md:text-xl font-bold text-slate-400">
                    / {practiceStats.totalMatches}
                  </span>
                </div>
                <div className={`text-xs font-semibold ${subtleText}`}>Matches Completed</div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 phone-landscape:grid-cols-2 lg:grid-cols-2 gap-1.5 pt-1">
                <div
                  className={`rounded-xl border px-2 py-1.5 text-center ${
                    isDarkMode
                      ? 'bg-[#0B1424]/70 border-slate-800'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className={`text-[10px] font-extrabold uppercase tracking-wider ${subtleText}`}>
                    Warmup
                  </div>
                  <div className="text-xs font-black tabular-nums mt-0.5">
                    {formatWarmupWindow(practiceTimes.warmup, practiceTimes.r1)}
                  </div>
                </div>
                {PRACTICE_ROUND_SLOTS.map((slot, idx) => {
                  const rs = practiceStats.roundStats.find((r) => r.slot === slot);
                  const roundTime =
                    idx === 0
                      ? formatCompactClock(practiceTimes.r1)
                      : idx === 1
                        ? formatCompactClock(practiceTimes.r2)
                        : formatCompactClock(practiceTimes.r3);
                  const completed = rs?.completed ?? 0;
                  const total = rs?.total ?? 0;
                  const isDone = total > 0 && completed === total;
                  return (
                    <div
                      key={slot}
                      className={`rounded-xl border px-2 py-1.5 text-center ${
                        isDone
                          ? isDarkMode
                            ? 'bg-emerald-500/10 border-emerald-500/30'
                            : 'bg-emerald-50 border-emerald-200'
                          : isDarkMode
                            ? 'bg-[#0B1424]/70 border-slate-800'
                            : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className={`text-[10px] font-extrabold uppercase tracking-wider tabular-nums ${subtleText}`}>
                        {roundTime} R{idx + 1}
                      </div>
                      <div
                        className={`text-xs font-black tabular-nums mt-0.5 ${
                          isDone
                            ? isDarkMode
                              ? 'text-emerald-300'
                              : 'text-emerald-700'
                            : ''
                        }`}
                      >
                        {total > 0 ? `${completed}/${total}` : '—'}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className={`pt-0.5 text-[11px] font-medium leading-snug ${subtleText}`}>
                <span className="font-bold">
                  {formatWarmupWindow(practiceTimes.warmup, practiceTimes.r1)} Warmup:
                </span>{' '}
                {PRACTICE_WARMUP_SUMMARY}
              </div>

              <div className={`text-xs phone-landscape:text-[11px] font-medium tabular-nums ${subtleText}`}>
                {m.date || 'Practice Day'} · {m.location.trim() || '—'}
              </div>
            </div>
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
                        : 'text-[#0B192C]'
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
                        : 'text-[#0B192C]'
                  }
                >
                  {oppGames}
                </span>
              </div>

              <div className={`pt-1 phone-landscape:pt-0.5 text-xs phone-landscape:text-[11px] font-medium tabular-nums ${subtleText}`}>
                {m.date || 'Match Day'} · {m.location.trim() || '—'}
              </div>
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
                  <span className="truncate">Practice · Not logged to JTT</span>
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
      <section className="phone-landscape:col-span-7 phone-landscape:order-1 lg:col-span-8 lg:order-1 flex flex-col min-w-0">
        {isPractice ? (
          <div className={`px-4 md:px-6 xl:px-8 py-3 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${borderLineClass}`}>
            <h2 className="text-sm font-black tracking-tight">Pool Matchplay Scores</h2>
            <span className={`text-xs font-semibold ${subtleText}`}>
              Tap any match for tiebreaks
            </span>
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
          {isPractice && practiceStats ? (
            practiceHasPools ? (
              <>
                {practiceStats.pools.map((pool) => {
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
                        className={`px-4 md:px-6 phone-landscape:px-3 xl:px-8 py-2.5 phone-landscape:py-1.5 border-b flex items-center justify-between gap-2 text-xs phone-landscape:text-[11px] font-extrabold uppercase tracking-[0.12em] ${borderLineClass} ${subtleText} ${mutedSurface}`}
                      >
                        <span className="truncate">{poolHeading}</span>
                        <span className="tabular-nums shrink-0">
                          {pool.completedMatches}/{pool.totalMatches} Done
                        </span>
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
                {(() => {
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
                const completedInRound = slotCourts.filter(
                  (c) => !c.isDefaulted && c.ourScore.trim() && c.oppScore.trim()
                ).length;

                return (
                  <div key={slot}>
                    <div
                      className={`px-4 md:px-6 phone-landscape:px-3 xl:px-8 py-2.5 phone-landscape:py-1.5 border-b flex items-center justify-between gap-2 text-xs phone-landscape:text-[11px] font-extrabold uppercase tracking-[0.12em] ${borderLineClass} ${subtleText} ${mutedSurface}`}
                    >
                      <span>{stamp}</span>
                      <span className="tabular-nums shrink-0">
                        {completedInRound}/{slotCourts.length} Done
                      </span>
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
            isDarkMode ? 'bg-[#132238]/60' : 'bg-[#F8FAFC]'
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
                <span className="truncate">Practice Mode — not logged to JTT</span>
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
    </div>
  );
}
