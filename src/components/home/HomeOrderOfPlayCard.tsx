import { memo } from 'react';
import type { Court, Player, Team, UiStyles } from '../../types';
import { getPlayerName, splitCourtSides } from '../../utils/teamHelpers';
import { formatPracticeRoundStamp, formatPracticeScheduleLine } from '../../utils/practicePools';
import { InlineMeta } from '../InlineMeta';
import { ChevronRight } from '../Icons';
import { TennisCourtSvg } from '../TennisCourtSvg';

interface HomeOrderOfPlayCardProps {
  activeTeam: Team;
  orderedCourts: Court[];
  subs: Player[];
  isPractice: boolean;
  isDarkMode: boolean;
  ui: UiStyles;
  className?: string;
  onEditLineup: () => void;
  onOpenCourtSlotPicker: (courtId: string, slotIdx: number) => void;
  onOpenCourtScorecard: (courtId: string) => void;
}

export const HomeOrderOfPlayCard = memo(function HomeOrderOfPlayCard({
  activeTeam,
  orderedCourts,
  subs,
  isPractice,
  isDarkMode,
  ui,
  className = '',
  onEditLineup,
  onOpenCourtSlotPicker,
  onOpenCourtScorecard
}: HomeOrderOfPlayCardProps) {
  const m = activeTeam.matchInfo;
  const { cardSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;

  return (
    <section className={`border overflow-hidden ${cardSurface} ${className}`}>
      <div className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${borderLineClass}`}>
        <h3 className="text-sm font-extrabold tracking-tight">Order of Play</h3>
        <button
          type="button"
          onClick={onEditLineup}
          className={`text-xs font-bold hover:underline inline-flex items-center gap-0.5 shrink-0 ${subtleText}`}
        >
          <span>Edit Lineup</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {isPractice && (
        <div
          className={`px-5 py-2.5 border-b ${borderLineClass} ${
            isDarkMode ? 'bg-white/[0.02]' : 'bg-slate-50/75'
          }`}
        >
          <InlineMeta
            parts={[formatPracticeScheduleLine(activeTeam)]}
            className="text-xs font-extrabold tabular-nums leading-snug"
          />
        </div>
      )}

      {orderedCourts.length === 0 ? (
        <div className="p-8 text-center space-y-3">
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
          {orderedCourts.map((court) => {
            const courtTime = isPractice
              ? ''
              : court.timeSlot === '1st Hr'
                ? m.doublesTime
                : court.timeSlot === '2nd Hr'
                  ? m.singlesTime
                  : court.roundTime?.trim() || '';
            const courtTitle =
              isPractice && court.poolName?.trim()
                ? `${court.poolName.trim()} · ${court.label}`
                : court.label;
            const roundTag = isPractice
              ? formatPracticeRoundStamp(activeTeam, court.timeSlot, court)
              : courtTime;
            const slotNames = court.slots.map((pid) => getPlayerName(activeTeam, pid));
            const firstOpenIdx = court.slots.findIndex((pid) => !pid);
            const isFilled = court.slots.length > 0 && firstOpenIdx === -1;
            const hasScore = Boolean(court.ourScore.trim() || court.oppScore.trim());
            const isDefaulted = Boolean(court.isDefaulted);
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
                  if (isDefaulted || isFilled) {
                    onOpenCourtScorecard(court.id);
                  } else {
                    onOpenCourtSlotPicker(court.id, Math.max(0, firstOpenIdx));
                  }
                }}
                className={`w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left transition ${
                  isDarkMode ? 'hover:bg-slate-800/60' : 'hover:bg-slate-50/90'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    aria-hidden="true"
                    className={`w-1 self-stretch min-h-[38px] rounded-full shrink-0 ${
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
                    className={`w-14 h-11 rounded-xl overflow-hidden border shrink-0 flex items-center justify-center p-1 ${
                      isDefaulted ? 'opacity-45' : ''
                    } ${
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
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-extrabold tracking-tight">
                        {courtTitle}
                      </span>
                      {roundTag && (
                        <span className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                          - {roundTag}
                        </span>
                      )}
                    </div>
                    {isDefaulted ? (
                      <div
                        className={`text-sm font-bold leading-snug mt-0.5 ${
                          isDarkMode ? 'text-rose-400' : 'text-rose-600'
                        }`}
                      >
                        Defaulted
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-baseline gap-x-1.5 text-sm font-bold leading-snug mt-0.5">
                        {(() => {
                          const { isHeadToHead, sideSize } = splitCourtSides(court, activeTeam);
                          return slotNames.map((name, sIdx) => (
                            <span key={sIdx} className="inline-flex items-baseline gap-x-1.5 max-w-full">
                              <span
                                className={`whitespace-nowrap truncate ${
                                  name ? '' : isDarkMode ? 'text-amber-300' : 'text-amber-700'
                                }`}
                              >
                                {name || '+ Open Spot'}
                              </span>
                              {sIdx < slotNames.length - 1 && (
                                <span
                                  className={`shrink-0 ${
                                    isHeadToHead && sIdx === sideSize - 1
                                      ? `text-xs font-black uppercase tracking-wide ${subtleText}`
                                      : `font-normal ${subtleText}`
                                  }`}
                                >
                                  {isHeadToHead && sIdx === sideSize - 1 ? 'vs' : '/'}
                                </span>
                              )}
                            </span>
                          ));
                        })()}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span
                    className={`text-xs font-extrabold tabular-nums ${
                      isDefaulted
                        ? hasScore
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
                          : hasScore
                            ? isDarkMode
                              ? 'text-brand-lime'
                              : 'text-brand-navy'
                            : isDarkMode
                              ? 'text-emerald-400'
                              : 'text-emerald-700'
                    }`}
                  >
                    {isDefaulted
                      ? hasScore
                        ? scoreLabel
                        : 'Default'
                      : !isFilled
                        ? 'Fill Spot'
                        : hasScore
                          ? scoreLabel
                          : 'Score'}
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
  );
});
