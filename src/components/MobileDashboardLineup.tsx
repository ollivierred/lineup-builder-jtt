import type { AppTheme, Court, Player, Team, TimeSlot, UiStyles } from '../types';
import { getPlayerName, isTeamInPracticeMode, splitCourtSides } from '../utils/teamHelpers';
import {
  PRACTICE_ROUND_SLOTS,
  formatPracticeRoundStamp,
  formatPracticeScheduleLine,
  getPracticePoolNames,
  hasAssignedMatchplayPlayers,
  hasPracticePoolStructure
} from '../utils/practicePools';
import { ChevronRight } from './Icons';
import { InlineMeta } from './InlineMeta';
import { TennisCourtSvg } from './TennisCourtSvg';

interface MobileDashboardLineupProps {
  activeTeam: Team;
  subs: Player[];
  onOpenCourtSlotPicker: (courtId: string, slotIdx: number) => void;
  onOpenCourtScorecard: (courtId: string) => void;
  onEditLineup: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
  className?: string;
}

interface WaveGroup {
  key: string;
  label: string;
  time: string;
  courts: Court[];
  isPoolGroup?: boolean;
}

function getCourtScoreLabel(court: Court): string {
  const hasScore = Boolean(court.ourScore.trim() || court.oppScore.trim());
  if (!hasScore) return '';
  return `${court.ourScore || '0'}-${court.oppScore || '0'}${
    court.showTb && (court.ourTb.trim() || court.oppTb.trim())
      ? ` (${court.ourTb || '0'}-${court.oppTb.trim() || '0'})`
      : ''
  }`;
}

function getShortCourtTag(court: Court, waveIdx: number, isMixedWave: boolean): string {
  const numMatch = court.label.match(/#(\d+)/) || court.label.match(/Court\s+(\d+)/i);
  const num = numMatch ? numMatch[1] : String(waveIdx + 1);
  if (isMixedWave) {
    return court.type === 'Singles' ? `#${num}S` : `#${num}D`;
  }
  return `#${num}`;
}

export function MobileDashboardLineup({
  activeTeam,
  subs,
  onOpenCourtSlotPicker,
  onOpenCourtScorecard,
  onEditLineup,
  isDarkMode,
  theme,
  ui,
  className = ''
}: MobileDashboardLineupProps) {
  const { cardSurface, subtleText, borderLineClass, dividerClass, btnProps } = ui;
  const m = activeTeam.matchInfo;
  const isPractice = isTeamInPracticeMode(activeTeam);
  const practiceHasAssignedLineup = isPractice && hasAssignedMatchplayPlayers(activeTeam);
  const practiceHasPools = isPractice && hasPracticePoolStructure(activeTeam);
  const practicePoolNames = practiceHasPools ? getPracticePoolNames(activeTeam) : [];

  const waves: WaveGroup[] =
    isPractice && !practiceHasAssignedLineup
      ? []
      : practiceHasPools && practicePoolNames.length > 0
      ? [
          ...practicePoolNames
            .map((poolName) => {
              const poolCourts = PRACTICE_ROUND_SLOTS.flatMap((slot) =>
                activeTeam.courts.filter(
                  (c) => c.timeSlot === slot && (c.poolName || '').trim() === poolName
                )
              );
              if (poolCourts.length === 0) return null;
              const courtNums = Array.from(
                new Set(
                  poolCourts
                    .map((c) => c.label.split('·')[0]?.trim() || c.label.trim())
                    .filter(Boolean)
                )
              );
              return {
                key: `pool:${poolName}`,
                label: courtNums.length > 0 ? `${poolName} · ${courtNums.join(' & ')}` : poolName,
                time: '',
                courts: poolCourts,
                isPoolGroup: true
              };
            })
            .filter((g): g is NonNullable<typeof g> => Boolean(g)),
          ...(() => {
            const unpooled = PRACTICE_ROUND_SLOTS.flatMap((slot) =>
              activeTeam.courts.filter((c) => !c.poolName?.trim() && c.timeSlot === slot)
            );
            return unpooled.length > 0
              ? [{ key: 'pool:open', label: 'Open Courts', time: '', courts: unpooled, isPoolGroup: true }]
              : [];
          })()
        ]
      : (['1st Hr', '2nd Hr', '3rd Hr'] as TimeSlot[])
          .map((wave) => {
            const waveCourts = activeTeam.courts.filter((c) => c.timeSlot === wave);
            const hasDoubles = waveCourts.some((c) => c.type !== 'Singles');
            const hasSingles = waveCourts.some((c) => c.type === 'Singles');
            const label = isPractice
              ? formatPracticeRoundStamp(activeTeam, wave, waveCourts[0])
              : hasDoubles && hasSingles
                ? 'Doubles/Singles'
                : hasDoubles
                  ? 'Doubles'
                  : hasSingles
                    ? 'Singles'
                    : wave;
            return {
              key: `wave:${wave}`,
              label,
              time: isPractice
                ? ''
                : wave === '1st Hr'
                  ? m.doublesTime
                  : wave === '2nd Hr'
                    ? m.singlesTime
                    : waveCourts.find((c) => c.roundTime?.trim())?.roundTime?.trim() || '',
              courts: waveCourts
            };
          })
          .filter((w) => w.courts.length > 0);

  const handleCourtTap = (court: Court) => {
    if (court.isDefaulted) {
      onOpenCourtScorecard(court.id);
      return;
    }
    const firstOpenIdx = court.slots.findIndex((pid) => !pid);
    const isFilled = court.slots.length > 0 && firstOpenIdx === -1;
    if (!isFilled) {
      onOpenCourtSlotPicker(court.id, Math.max(0, firstOpenIdx));
    } else {
      onOpenCourtScorecard(court.id);
    }
  };

  return (
    <section className={`rounded-[24px] border shadow-xs overflow-hidden ${cardSurface} ${className}`}>
      {/* HEADER BAR */}
      <div className={`px-4 py-3.5 border-b flex items-center justify-between gap-2 ${borderLineClass}`}>
        <h3 className="text-sm font-extrabold tracking-tight">Order of Play</h3>
        <button
          type="button"
          onClick={onEditLineup}
          className={`min-h-[32px] inline-flex items-center gap-0.5 text-xs font-bold hover:underline shrink-0 ${subtleText}`}
        >
          <span>Edit Lineup</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {isPractice && (
        <div
          className={`px-4 py-2.5 border-b ${borderLineClass} ${
            isDarkMode ? 'bg-white/[0.02]' : 'bg-slate-50/75'
          }`}
        >
          <InlineMeta
            parts={[formatPracticeScheduleLine(activeTeam)]}
            className="text-xs font-extrabold tabular-nums leading-snug"
          />
        </div>
      )}

      {/* WAVE-GROUPED MINI-COURT ROWS */}
      {waves.length === 0 ? (
        <div className="p-6 text-center space-y-3">
          <p className={`text-sm font-semibold ${subtleText}`}>
            {isPractice
              ? 'No groups or matches built yet.'
              : 'No courts scheduled for this match yet.'}
          </p>
          <button type="button" onClick={onEditLineup} {...btnProps('primary', 'sm')}>
            Set Lineup
          </button>
        </div>
      ) : (
        <div className={`divide-y ${dividerClass}`}>
          {waves.map((wave) => {
            const isMixed =
              wave.label === 'Doubles/Singles' ||
              (isPractice &&
                wave.courts.some((c) => c.type !== 'Singles') &&
                wave.courts.some((c) => c.type === 'Singles'));

            return (
              <div key={wave.key} className="px-4 py-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide min-w-0">
                  <span style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}>
                    {wave.label}
                  </span>
                  {wave.time && (
                    <span className={`font-semibold tabular-nums ${subtleText}`}>
                      - {wave.time}
                    </span>
                  )}
                </div>

                <div className={`divide-y ${dividerClass}`}>
                  {wave.courts.map((court, idx) => {
                    const isDefaulted = Boolean(court.isDefaulted);
                    const firstOpenIdx = court.slots.findIndex((pid) => !pid);
                    const isFilled = !isDefaulted && court.slots.length > 0 && firstOpenIdx === -1;
                    const scoreLabel = getCourtScoreLabel(court);
                    const names = court.slots.map((pid) => getPlayerName(activeTeam, pid));
                    const tag = wave.isPoolGroup
                      ? formatPracticeRoundStamp(activeTeam, court.timeSlot, court)
                      : getShortCourtTag(court, idx, isMixed);

                    return (
                      <button
                        key={court.id}
                        type="button"
                        onClick={() => handleCourtTap(court)}
                        className={`w-full min-h-[56px] py-2.5 first:pt-1 last:pb-0.5 flex items-center justify-between gap-3 text-left transition ${
                          isDarkMode ? 'active:bg-white/5' : 'active:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span
                            aria-hidden="true"
                            className={`w-1 self-stretch min-h-[36px] rounded-full shrink-0 ${
                              isDefaulted
                                ? isDarkMode
                                  ? 'bg-rose-400/70'
                                  : 'bg-rose-400'
                                : !isFilled
                                  ? isDarkMode
                                    ? 'bg-amber-400/80'
                                    : 'bg-amber-500'
                                  : isDarkMode
                                    ? 'bg-emerald-400'
                                    : 'bg-emerald-500'
                            }`}
                          />
                          <div
                            aria-hidden="true"
                            className={`w-12 h-9 rounded-lg overflow-hidden border shrink-0 flex items-center justify-center p-0.5 ${
                              isDefaulted ? 'opacity-45' : ''
                            } ${
                              isDarkMode
                                ? 'bg-slate-900 border-slate-700/80'
                                : 'bg-slate-100/90 border-slate-200/90'
                            }`}
                          >
                            <TennisCourtSvg
                              courtType={court.type}
                              isDarkMode={isDarkMode}
                              className="w-full h-full rounded-[2px]"
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-[11px] font-extrabold">
                              <span
                                className="tabular-nums"
                                style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                              >
                                {wave.isPoolGroup
                                  ? tag
                                  : court.poolName?.trim()
                                    ? `${court.poolName.trim()} · ${tag}`
                                    : tag}
                              </span>
                              <span className={`font-semibold truncate ${subtleText}`}>
                                {court.type}
                              </span>
                            </div>
                            {isDefaulted ? (
                              <div
                                className={`text-[13px] font-bold leading-snug mt-0.5 ${
                                  isDarkMode ? 'text-rose-400' : 'text-rose-600'
                                }`}
                              >
                                Defaulted
                              </div>
                            ) : (
                              <div className="flex flex-col text-[13px] font-bold leading-snug mt-0.5">
                                {(() => {
                                  const { isHeadToHead, sideSize } = splitCourtSides(court, activeTeam);
                                  if (!isHeadToHead) {
                                    return names.map((name, sIdx) => (
                                      <span
                                        key={sIdx}
                                        className="inline-flex items-baseline gap-x-1.5 max-w-full"
                                      >
                                        <span
                                          className={`truncate ${
                                            name ? '' : isDarkMode ? 'text-amber-300' : 'text-amber-700'
                                          }`}
                                        >
                                          {name || '+ Open Spot'}
                                        </span>
                                        {sIdx < names.length - 1 && (
                                          <span className={`font-normal shrink-0 ${subtleText}`}>/</span>
                                        )}
                                      </span>
                                    ));
                                  }
                                  const sideANames = names.slice(0, sideSize);
                                  const sideBNames = names.slice(sideSize);
                                  const renderSide = (sideNames: string[]) => (
                                    <span className="inline-flex flex-wrap items-baseline gap-x-1 max-w-full">
                                      {sideNames.map((name, idxInSide) => (
                                        <span
                                          key={idxInSide}
                                          className="inline-flex items-baseline gap-x-1 max-w-full"
                                        >
                                          <span
                                            className={`truncate ${
                                              name ? '' : isDarkMode ? 'text-amber-300' : 'text-amber-700'
                                            }`}
                                          >
                                            {name || '+ Open'}
                                          </span>
                                          {idxInSide < sideNames.length - 1 && (
                                            <span className={`font-normal shrink-0 ${subtleText}`}>/</span>
                                          )}
                                        </span>
                                      ))}
                                    </span>
                                  );
                                  return (
                                    <>
                                      {renderSide(sideANames)}
                                      <span className={`text-[10px] font-black uppercase tracking-wider ${subtleText}`}>
                                        vs
                                      </span>
                                      {renderSide(sideBNames)}
                                    </>
                                  );
                                })()}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`text-xs font-extrabold tabular-nums ${
                              isDefaulted
                                ? scoreLabel
                                  ? isDarkMode
                                    ? 'text-rose-300'
                                    : 'text-rose-700'
                                  : isDarkMode
                                    ? 'text-rose-400'
                                    : 'text-rose-600'
                                : !isFilled
                                  ? isDarkMode
                                    ? 'text-amber-300'
                                    : 'text-amber-700'
                                  : scoreLabel
                                    ? isDarkMode
                                      ? 'text-brand-lime'
                                      : 'text-brand-navy'
                                    : isDarkMode
                                      ? 'text-emerald-400'
                                      : 'text-emerald-700'
                            }`}
                          >
                            {isDefaulted
                              ? scoreLabel || 'Default'
                              : !isFilled
                                ? 'Fill'
                                : scoreLabel || 'Score'}
                          </span>
                          <ChevronRight className={`w-3.5 h-3.5 ${subtleText}`} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* BENCH / SUBS FOOTER */}
      <div
        className={`px-4 py-3 border-t flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs ${borderLineClass} ${
          isDarkMode ? 'bg-white/[0.02]' : 'bg-slate-50/70'
        }`}
      >
        <span className={`font-extrabold tabular-nums ${subtleText}`}>
          Bench · Subs ({subs.length})
        </span>
        <span className="font-bold">
          {subs.length > 0
            ? subs.map((sub) => sub.name).join(' · ')
            : 'All available players assigned'}
        </span>
      </div>
    </section>
  );
}
