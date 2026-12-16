import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Player, Team, UiStyles } from '../../types';
import { useDialogFocus } from '../../utils/uiHelpers';
import {
  PRACTICE_ROUND_SLOTS,
  computePracticeScorecardStats,
  formatPracticeScheduleLine,
  formatRoundDuration,
  formatWarmupWindow,
  getPracticePoolByes,
  getPracticeRoundLabel,
  getPracticeRoundTimes
} from '../../utils/practicePools';
import { shareOrDownloadMatchplaySheetImage } from '../../utils/matchplaySheetsImage';
import { formatCourtMatchup } from '../../utils/teamHelpers';
import { Printer, Share, X } from '../Icons';
import { InlineMeta } from '../InlineMeta';

interface MatchplayPrintSheetsModalProps {
  activeTeam: Team;
  subs: Player[];
  initialGroupFilter?: string;
  onClose: () => void;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  ui: UiStyles;
}

type SheetTab = 'court' | 'coach';

export function MatchplayPrintSheetsModal({
  activeTeam,
  subs,
  initialGroupFilter = 'all',
  onClose,
  showToast,
  isDarkMode,
  ui
}: MatchplayPrintSheetsModalProps) {
  const { cardSurface, subtleText, borderLineClass, segmentedTrack, segmentedTabProps, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);

  const m = activeTeam.matchInfo;
  const times = getPracticeRoundTimes(activeTeam);
  const stats = computePracticeScorecardStats(activeTeam);
  const activeSlots = PRACTICE_ROUND_SLOTS.slice(0, times.roundCount);
  const hasPools =
    stats.pools.length > 0 && activeTeam.courts.some((c) => Boolean(c.poolName?.trim()));
  const poolNames = stats.pools.map((p) => p.poolName);

  const [sheetTab, setSheetTab] = useState<SheetTab>(hasPools ? 'court' : 'coach');
  const [selectedPool, setSelectedPool] = useState<string>(() =>
    initialGroupFilter !== 'all' && poolNames.includes(initialGroupFilter) ? initialGroupFilter : 'all'
  );
  const [blankScores, setBlankScores] = useState(true);
  const [onePerPage, setOnePerPage] = useState(true);
  const [isExportingImage, setIsExportingImage] = useState(false);

  useEffect(() => {
    const cleanupPrintClass = () => {
      document.body.classList.remove('matchplay-printing');
    };
    window.addEventListener('afterprint', cleanupPrintClass);
    return () => {
      window.removeEventListener('afterprint', cleanupPrintClass);
      cleanupPrintClass();
    };
  }, []);

  const sessionTitle = (m.opponent || '').trim() || activeTeam.name || 'Club Matchplay';
  const sessionMeta = [m.date || 'Matchplay', (m.location || '').trim(), times.timeWindow]
    .filter(Boolean)
    .join(' · ');
  const pacingSummary = formatPracticeScheduleLine(activeTeam);
  const warmupDisplay = formatWarmupWindow(times.warmup) || 'None';
  const unpooledCourts = activeTeam.courts.filter((c) => !c.poolName?.trim());

  const visiblePools =
    sheetTab === 'court' && selectedPool !== 'all'
      ? stats.pools.filter((p) => p.poolName === selectedPool)
      : stats.pools;

  const handlePrint = () => {
    document.body.classList.add('matchplay-printing');
    // Allow React portal + print CSS to settle before invoking system print dialog
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('matchplay-printing');
      }, 1000);
    }, 60);
  };

  const handleSaveImage = async () => {
    if (isExportingImage) return;
    setIsExportingImage(true);
    try {
      const outcome = await shareOrDownloadMatchplaySheetImage({
        team: activeTeam,
        subs,
        mode: sheetTab,
        poolName: sheetTab === 'court' && selectedPool !== 'all' ? selectedPool : undefined,
        blankScores
      });
      if (outcome === 'downloaded') {
        showToast(sheetTab === 'coach' ? 'Coach sheet image saved' : 'Court sheet image saved');
      }
    } catch {
      showToast('Could not create sheet image');
    } finally {
      setIsExportingImage(false);
    }
  };

  const renderScoreBoxes = (ourScore: string, oppScore: string, compact = false) => {
    const valA = blankScores ? '' : ourScore.trim();
    const valB = blankScores ? '' : oppScore.trim();
    const sizeCls = compact ? 'w-9 h-8 text-xs' : 'w-11 h-9 text-sm';
    return (
      <div className="flex items-center gap-1.5 shrink-0">
        <span
          className={`${sizeCls} rounded-lg border-2 border-slate-400 bg-slate-50 flex items-center justify-center font-black tabular-nums text-slate-900`}
        >
          {valA}
        </span>
        <span className="text-slate-500 font-black">–</span>
        <span
          className={`${sizeCls} rounded-lg border-2 border-slate-400 bg-slate-50 flex items-center justify-center font-black tabular-nums text-slate-900`}
        >
          {valB}
        </span>
      </div>
    );
  };

  const renderCourtSheetsDocument = (forPrint = false) => {
    if (!hasPools || visiblePools.length === 0) {
      return renderCoachSheetDocument();
    }

    return (
      <div
        className={
          forPrint
            ? onePerPage
              ? 'space-y-0'
              : 'grid grid-cols-1 gap-5'
            : 'space-y-4'
        }
      >
        {visiblePools.map((pool) => {
          const displayPool = pool.poolName.replace(/^Pool\s+/i, 'Group ');
          const courtText = pool.courtLabels.length > 0 ? pool.courtLabels.join(' & ') : '';
          return (
            <article
              key={pool.poolName}
              className={`bg-white text-slate-900 border-2 border-slate-900 rounded-xl overflow-hidden print-avoid-break ${
                forPrint && onePerPage ? 'print-page-break' : ''
              }`}
            >
              {/* Court Sheet Header */}
              <div className="bg-slate-900 text-white px-5 py-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <InlineMeta
                    parts={[sessionTitle, m.date]}
                    className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-300 leading-snug"
                  />
                  <h3 className="text-xl font-black tracking-tight mt-0.5 leading-tight">
                    <span>{displayPool}</span>
                    {courtText && (
                      <>
                        {' — '}
                        <span className="whitespace-nowrap">{courtText}</span>
                      </>
                    )}
                  </h3>
                </div>
                <div className="text-right shrink-0 text-xs font-bold text-slate-200 tabular-nums">
                  {times.timeWindow && <div className="whitespace-nowrap">{times.timeWindow}</div>}
                  <div className="text-[11px] text-slate-300 mt-0.5 whitespace-nowrap">
                    {times.roundCount} {times.roundCount === 1 ? 'round' : 'rounds'} ·{' '}
                    {formatRoundDuration(times.roundDurationMinutes)} each
                  </div>
                </div>
              </div>

              {/* Players & Warmup Strip */}
              <div className="px-5 py-2.5 bg-slate-100 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-bold text-slate-800 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                  <span className="uppercase tracking-wider text-[10px] font-extrabold text-slate-500">
                    Players:
                  </span>
                  {pool.players.length > 0 ? (
                    <InlineMeta parts={pool.players.map((p) => p.name)} />
                  ) : (
                    <span>Open Group</span>
                  )}
                </div>
                {warmupDisplay !== 'None' && (
                  <div className="font-extrabold text-slate-900 tabular-nums shrink-0 whitespace-nowrap">
                    Warmup: {warmupDisplay}
                  </div>
                )}
              </div>

              {/* Round Matchups */}
              <div className="divide-y divide-slate-200">
                {activeSlots.map((slot) => {
                  const roundCourts = pool.courtsByRound[slot] || [];
                  if (roundCourts.length === 0) return null;
                  const byes = pool.byesByRound[slot] || [];
                  const roundLabel = getPracticeRoundLabel(slot);

                  return (
                    <div key={`${pool.poolName}-${slot}`} className="px-5 py-3.5 space-y-2">
                      {roundCourts.map((c) => {
                        const matchup = formatCourtMatchup(activeTeam, c, 'Open');
                        const rowTitle = roundCourts.length > 1 ? `${roundLabel} · ${c.label}` : roundLabel;
                        return (
                          <div key={c.id} className="flex items-center justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-slate-500">
                                {rowTitle}
                              </div>
                              <div className="text-sm sm:text-base font-black text-slate-900 leading-snug mt-0.5">
                                {c.isDefaulted ? 'Defaulted' : matchup.sideAText}
                              </div>
                              <div className="text-xs sm:text-sm font-semibold text-slate-600 leading-snug">
                                vs{' '}
                                {matchup.isHeadToHead
                                  ? matchup.sideBText
                                  : (c.oppNames || []).filter(Boolean).join(' / ') || 'Open'}
                              </div>
                            </div>
                            {renderScoreBoxes(c.ourScore, c.oppScore)}
                          </div>
                        );
                      })}
                      {byes.length > 0 && (
                        <div className="text-xs font-bold text-slate-600 pt-0.5">
                          Bye: {byes.map((b) => b.name).join(', ')}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Quiet Footer Cue */}
              <div className="px-5 py-2 bg-slate-50 border-t border-slate-200 text-[11px] font-semibold text-slate-500">
                Record game score after each round and return sheet to coach.
              </div>
            </article>
          );
        })}
      </div>
    );
  };

  const renderCoachSheetDocument = () => {
    return (
      <article className="bg-white text-slate-900 border-2 border-slate-900 rounded-xl overflow-hidden">
        {/* Master Coach Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-slate-300">
              Coach Master Sheet
            </div>
            <h3 className="text-xl font-black tracking-tight mt-0.5">{sessionTitle}</h3>
            {sessionMeta && (
              <InlineMeta
                parts={[sessionMeta]}
                className="text-xs font-semibold text-slate-200 mt-1 tabular-nums leading-snug"
              />
            )}
          </div>
          <div className="text-left sm:text-right text-xs tabular-nums">
            <div className="sm:hidden">
              <InlineMeta
                parts={[pacingSummary]}
                className="font-extrabold text-white leading-snug"
              />
            </div>
            <div className="hidden sm:block">
              <InlineMeta
                parts={[pacingSummary]}
                align="right"
                className="font-extrabold text-white leading-snug"
              />
            </div>
            {stats.pools.length > 0 && (
              <div className="text-[11px] font-semibold text-slate-300 mt-0.5 whitespace-nowrap">
                {stats.pools.length} {stats.pools.length === 1 ? 'group' : 'groups'}
              </div>
            )}
          </div>
        </div>

        {/* All Groups Grid */}
        <div className="p-4">
          {hasPools ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {stats.pools.map((pool) => {
                const displayPool = pool.poolName.replace(/^Pool\s+/i, 'Group ');
                const courtText = pool.courtLabels.length > 0 ? pool.courtLabels.join(' & ') : '';
                return (
                  <div
                    key={pool.poolName}
                    className="border border-slate-300 rounded-lg overflow-hidden print-avoid-break"
                  >
                    <div className="px-3 py-2 bg-slate-100 border-b border-slate-300 flex items-center justify-between gap-2">
                      <span className="text-xs font-black uppercase tracking-wider text-slate-900">
                        {courtText ? `${displayPool} · ${courtText}` : displayPool}
                      </span>
                      <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                        {pool.players.length} players
                      </span>
                    </div>
                    <div className="divide-y divide-slate-200">
                      {activeSlots.map((slot) => {
                        const roundCourts = pool.courtsByRound[slot] || [];
                        if (roundCourts.length === 0) return null;
                        const byes = pool.byesByRound[slot] || [];
                        const roundLabel = getPracticeRoundLabel(slot);
                        return (
                          <div key={`${pool.poolName}-${slot}`} className="px-3 py-2 space-y-1">
                            {roundCourts.map((c) => {
                              const matchup = formatCourtMatchup(activeTeam, c, 'Open');
                              return (
                                <div key={c.id} className="flex items-center justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                                      {roundCourts.length > 1 ? `${roundLabel} · ${c.label}` : roundLabel}
                                    </div>
                                    <div className="text-xs font-extrabold text-slate-900 leading-snug">
                                      {c.isDefaulted ? 'Defaulted' : matchup.sideAText}
                                    </div>
                                    <div className="text-[11px] font-semibold text-slate-600 leading-snug">
                                      vs {matchup.isHeadToHead ? matchup.sideBText : 'Open'}
                                    </div>
                                  </div>
                                  {renderScoreBoxes(c.ourScore, c.oppScore, true)}
                                </div>
                              );
                            })}
                            {byes.length > 0 && (
                              <div className="text-[11px] font-semibold text-slate-500">
                                Bye: {byes.map((b) => b.name).join(', ')}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {unpooledCourts.length > 0 && (
                <div className="border border-slate-300 rounded-lg overflow-hidden print-avoid-break">
                  <div className="px-3 py-2 bg-slate-100 border-b border-slate-300 text-xs font-black uppercase tracking-wider text-slate-900">
                    Open Courts
                  </div>
                  <div className="divide-y divide-slate-200">
                    {activeSlots.flatMap((slot) =>
                      unpooledCourts
                        .filter((c) => c.timeSlot === slot)
                        .map((c) => {
                          const matchup = formatCourtMatchup(activeTeam, c, 'Open');
                          return (
                            <div key={c.id} className="px-3 py-2 flex items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                                  {getPracticeRoundLabel(slot)} · {c.label}
                                </div>
                                <div className="text-xs font-extrabold text-slate-900">
                                  {matchup.sideAText}
                                </div>
                                <div className="text-[11px] font-semibold text-slate-600">
                                  vs {matchup.isHeadToHead ? matchup.sideBText : 'Open'}
                                </div>
                              </div>
                              {renderScoreBoxes(c.ourScore, c.oppScore, true)}
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-300 rounded-lg overflow-hidden">
              {activeSlots.map((slot) => {
                const slotCourts = activeTeam.courts.filter((c) => c.timeSlot === slot);
                if (slotCourts.length === 0) return null;
                const byes: string[] = [];
                stats.pools.forEach((p) => {
                  getPracticePoolByes(activeTeam, p.poolName, slot).forEach((b) =>
                    byes.push(`${b.name} (${p.poolName})`)
                  );
                });
                return (
                  <div key={slot} className="p-3 space-y-2 print-avoid-break">
                    <div className="text-xs font-black uppercase tracking-wider text-slate-700">
                      {getPracticeRoundLabel(slot)}
                    </div>
                    {slotCourts.map((c) => {
                      const matchup = formatCourtMatchup(activeTeam, c, 'Open');
                      return (
                        <div key={c.id} className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-bold text-slate-500">{c.label}</div>
                            <div className="text-xs font-extrabold text-slate-900">
                              {matchup.sideAText} vs {matchup.isHeadToHead ? matchup.sideBText : 'Open'}
                            </div>
                          </div>
                          {renderScoreBoxes(c.ourScore, c.oppScore, true)}
                        </div>
                      );
                    })}
                    {byes.length > 0 && (
                      <div className="text-[11px] font-semibold text-slate-500">
                        Byes: {byes.join(', ')}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {subs.length > 0 && (
            <div className="mt-3.5 px-3.5 py-2.5 rounded-lg bg-slate-100 border border-slate-300 text-xs text-slate-800">
              <span className="font-black uppercase tracking-wider text-[10px] text-slate-500 mr-1.5">
                Bench / Rotating:
              </span>
              <span className="font-bold">{subs.map((s) => s.name).join(' · ')}</span>
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Printable Matchplay Court and Coach Sheets"
          className={`w-full sm:max-w-3xl max-h-[92dvh] rounded-t-3xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${cardSurface}`}
        >
          {/* Modal Header */}
          <div className={`px-4 sm:px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${borderLineClass}`}>
            <div className="min-w-0">
              <h2 className="text-base font-black tracking-tight truncate">Court & Coach Sheets</h2>
              <p className={`text-xs font-medium truncate ${subtleText}`}>
                Print for clipboards & court fences, or save an image for co-coaches
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sheets preview"
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition shrink-0 ${
                isDarkMode ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-100 text-slate-600'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Controls Bar */}
          <div className={`px-4 sm:px-5 py-3 border-b space-y-2.5 shrink-0 ${borderLineClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div
                role="tablist"
                aria-label="Sheet type"
                className={`grid grid-cols-2 p-1 rounded-xl gap-1 w-full sm:w-auto sm:min-w-[260px] ${segmentedTrack}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={sheetTab === 'court'}
                  disabled={!hasPools}
                  onClick={() => setSheetTab('court')}
                  {...segmentedTabProps(sheetTab === 'court', 'py-1.5 text-xs disabled:opacity-40')}
                >
                  Court Sheets
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sheetTab === 'coach'}
                  onClick={() => setSheetTab('coach')}
                  {...segmentedTabProps(sheetTab === 'coach', 'py-1.5 text-xs')}
                >
                  Coach Master
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={blankScores}
                    onChange={(e) => setBlankScores(e.target.checked)}
                    className="w-4 h-4 rounded accent-emerald-600"
                  />
                  <span>Blank score boxes</span>
                </label>
                {sheetTab === 'court' && visiblePools.length > 1 && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={onePerPage}
                      onChange={(e) => setOnePerPage(e.target.checked)}
                      className="w-4 h-4 rounded accent-emerald-600"
                    />
                    <span>1 group per page</span>
                  </label>
                )}
              </div>
            </div>

            {sheetTab === 'court' && poolNames.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedPool('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap shrink-0 transition ${
                    selectedPool === 'all'
                      ? isDarkMode
                        ? 'bg-slate-800 text-white'
                        : 'bg-slate-900 text-white'
                      : isDarkMode
                        ? 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  All Groups ({poolNames.length})
                </button>
                {poolNames.map((name) => {
                  const active = selectedPool === name;
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setSelectedPool(name)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap shrink-0 transition ${
                        active
                          ? isDarkMode
                            ? 'bg-slate-800 text-white'
                            : 'bg-slate-900 text-white'
                          : isDarkMode
                            ? 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {name.replace(/^Pool\s+/i, 'Group ')}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live Ink-Friendly Preview Area */}
          <div
            className={`flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-5 ${
              isDarkMode ? 'bg-slate-950/75' : 'bg-slate-200/70'
            }`}
          >
            {sheetTab === 'court' ? renderCourtSheetsDocument(false) : renderCoachSheetDocument()}
          </div>

          {/* Sticky Bottom Actions */}
          <div
            className={`px-4 sm:px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t flex items-center justify-between gap-2.5 shrink-0 ${borderLineClass}`}
          >
            <button
              type="button"
              disabled={isExportingImage}
              onClick={handleSaveImage}
              {...btnProps('secondary', 'md', 'flex-1 sm:flex-none whitespace-nowrap')}
            >
              <Share className="w-4 h-4 shrink-0" />
              <span>{isExportingImage ? 'Creating...' : 'Save Image'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              {...btnProps('primary', 'md', 'flex-1 sm:flex-none whitespace-nowrap')}
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Print / PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated Print-Only Portal (rendered clean black-on-white when window.print() fires) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="matchplay-print-portal">
            {sheetTab === 'court' ? renderCourtSheetsDocument(true) : renderCoachSheetDocument()}
          </div>,
          document.body
        )}
    </>
  );
}
