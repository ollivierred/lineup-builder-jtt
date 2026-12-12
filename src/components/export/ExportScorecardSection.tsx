import { useState } from 'react';
import type { MutableRefObject } from 'react';
import type {
  AppTheme,
  Court,
  ExportMessageMode,
  ExportSubTab,
  Player,
  Team,
  UiStyles
} from '../../types';
import { shareOrDownloadScorecardImage } from '../../utils/scorecardImage';
import { getPlayerName } from '../../utils/teamHelpers';
import { Check, Info, Share } from '../Icons';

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
  logActiveTeamFromScorecard: () => void;
  isViewOnlyMode: boolean;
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
  logActiveTeamFromScorecard,
  isViewOnlyMode,
  showToast,
  isDarkMode,
  theme,
  ui
}: ExportScorecardSectionProps) {
  const m = activeTeam.matchInfo;
  const { cardSurface, mutedSurface, inputSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;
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

  if ((m.homeAway || 'Home') === 'Away') {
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
              Only Home captains record game scores. Log W/L/T in History or send Coach Text below.
            </p>
          </div>
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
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
              <span className="lg:hidden phone-landscape:hidden">Tap any court for opponents &amp; tiebreaks</span>
              <span className="hidden phone-landscape:inline lg:hidden">Scoreboard</span>
              <span className="hidden lg:inline">Broadcast Desk</span>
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
          <div
            className={`border-b phone-landscape:border-b-0 lg:border-b-0 px-4 md:px-6 phone-landscape:px-3 py-4 md:py-5 phone-landscape:py-3.5 lg:py-10 text-center space-y-2 phone-landscape:space-y-1.5 lg:space-y-4 ${mutedSurface} phone-landscape:bg-transparent lg:bg-transparent`}
          >
            <div className={`text-xs phone-landscape:text-[10px] font-extrabold uppercase tracking-[0.14em] ${subtleText}`}>
              Total Games Won
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] phone-landscape:flex phone-landscape:flex-col phone-landscape:gap-0.5 items-center gap-2 text-sm phone-landscape:text-xs font-extrabold leading-snug phone-landscape:leading-tight">
              <span className="break-words text-right phone-landscape:text-center">{activeTeam.name || 'My JTT Team'}</span>
              <span className={`text-xs phone-landscape:text-[10px] font-bold phone-landscape:uppercase ${subtleText}`}>vs</span>
              <span className="break-words text-left phone-landscape:text-center">{m.opponent.trim() || 'Opponent'}</span>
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

          {/* Desktop & Phone Landscape Log Controls */}
          <div
            className={`hidden phone-landscape:flex lg:flex items-center gap-2 lg:gap-3 shrink-0 mt-auto phone-landscape:mt-0 px-6 phone-landscape:px-3 py-4 phone-landscape:py-2.5 border-t justify-between ${
              isDarkMode ? 'border-white/10' : 'border-slate-200'
            }`}
          >
            {isTeamLogged ? (
              <>
                <div
                  className={`min-w-0 flex items-center gap-1.5 text-xs font-extrabold ${
                    isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
                  }`}
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span className="truncate">Logged</span>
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
        <div className={`hidden lg:flex px-6 xl:px-8 py-4 border-b items-center justify-between gap-2 shrink-0 ${borderLineClass}`}>
          <h2 className="text-sm font-black tracking-tight">Court Scores</h2>
          <span className={`text-xs font-semibold ${subtleText}`}>
            Click any court to add opponent names or tiebreaks
          </span>
        </div>

        <div className={`flex-1 divide-y ${dividerClass}`}>
          {[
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
                  {sec.courts.map((c) => {
                    const ourNames = c.slots.map((pid) => getPlayerName(activeTeam, pid) || 'Open');
                    const oppNames = (c.oppNames || []).filter(Boolean);
                    const oVal = parseInt(c.ourScore, 10);
                    const aVal = parseInt(c.oppScore, 10);
                    const weWon = !Number.isNaN(oVal) && !Number.isNaN(aVal) && oVal > aVal;
                    const hasTb = Boolean(c.ourTb || c.oppTb);
                    const ourInputIdx = flatQuickScoreIdx++;
                    const oppInputIdx = flatQuickScoreIdx++;

                    const openDrawer = () => {
                      if (isViewOnlyMode) return showToast('View-Only Mode is active');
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
                          aria-label={`Edit opponents and tiebreak for ${c.label}`}
                          className="min-w-0 flex-1 text-left space-y-1 phone-landscape:space-y-0.5 rounded-xl -my-1 -ml-1.5 px-1.5 py-1 hover:bg-slate-500/5 active:bg-slate-500/10 transition"
                        >
                          <div className={`text-xs phone-landscape:text-[11px] font-extrabold uppercase tracking-wide ${subtleText}`}>
                            {c.label}
                          </div>
                          <div className="space-y-0.5 md:space-y-0 md:flex md:items-baseline md:gap-1.5 md:flex-wrap">
                            <span
                              className={`text-sm md:text-[15px] phone-landscape:text-[13px] font-extrabold break-words leading-snug ${
                                c.isDefaulted ? 'text-rose-600 dark:text-rose-400' : ''
                              }`}
                            >
                              {c.isDefaulted ? 'Defaulted' : ourNames.join(' / ')}
                            </span>
                          </div>
                          <div className={`text-xs phone-landscape:text-[11px] font-medium break-words leading-snug ${subtleText}`}>
                            {c.isDefaulted
                              ? oppNames.length > 0
                                ? `vs ${oppNames.join(' / ')}`
                                : 'Tap to enter default score or restore'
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
                              readOnly={isViewOnlyMode}
                              placeholder="–"
                              aria-label={`${activeTeam.name} score for ${c.label}`}
                              value={c.ourScore}
                              onClick={() => {
                                if (isViewOnlyMode) showToast('View-Only Mode is active');
                              }}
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
                              readOnly={isViewOnlyMode}
                              placeholder="–"
                              aria-label={`Opponent score for ${c.label}`}
                              value={c.oppScore}
                              onClick={() => {
                                if (isViewOnlyMode) showToast('View-Only Mode is active');
                              }}
                              onChange={(e) => handleQuickScoreInput(c.id, 'opp', e.target.value, oppInputIdx)}
                              className={`w-11 h-11 phone-landscape:w-9 phone-landscape:h-9 rounded-xl border text-center text-base phone-landscape:text-sm font-black tabular-nums ${inputSurface}`}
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
                  })}
                </div>
              </div>
            ))}
        </div>

        {subs.length > 0 && (
          <div className={`mt-auto px-4 md:px-6 xl:px-8 py-3.5 border-t text-xs leading-relaxed ${borderLineClass} ${mutedSurface}`}>
            <span className="font-extrabold">Matchplay / Subs:</span> {subs.map((s) => s.name).join(' · ')}
          </div>
        )}

        {/* Mobile & Tablet Portrait Bottom Log Action (< lg, hidden in phone-landscape since Scoreboard panel hosts it) */}
        <div
          className={`lg:hidden phone-landscape:hidden px-4 md:px-6 py-3 border-t flex items-center justify-between gap-2.5 ${borderLineClass} ${
            isDarkMode ? 'bg-[#132238]/60' : 'bg-[#F8FAFC]'
          }`}
        >
          {isTeamLogged ? (
            <>
              <div className="min-w-0 flex items-center gap-1.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">
                <Check className="w-4 h-4 shrink-0" />
                <span className="truncate">Match logged to History</span>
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
