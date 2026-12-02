import { useEffect, useRef, useState } from 'react';
import type { AppTheme, Court, CourtType, Player, PlayerStats, SlotRef, Team, TimeSlot, UiStyles } from '../types';
import { ArrowLeftRight, MoreHorizontal, Sparkles } from './Icons';

interface LineupTabProps {
  activeTeam: Team;
  playerStats: Record<string, PlayerStats>;
  subs: Player[];
  swapSource: SlotRef | null;
  setSwapSource: (slot: SlotRef | null) => void;
  openCourtMenuId: string | null;
  setOpenCourtMenuId: React.Dispatch<React.SetStateAction<string | null>>;
  isViewOnlyMode: boolean;
  showToast: (msg: string) => void;
  setActiveSlotPicker: (slot: SlotRef | null) => void;
  smartAutoFillLineup: () => void;
  addCourt: (type?: CourtType) => void;
  moveCourtTimeSlot: (courtId: string, targetSlot: TimeSlot) => void;
  removeCourt: (courtId: string) => void;
  handleSwapTap: (courtId: string, slotIdx: number) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function LineupTab({
  activeTeam,
  playerStats,
  subs,
  swapSource,
  setSwapSource,
  openCourtMenuId,
  setOpenCourtMenuId,
  isViewOnlyMode,
  showToast,
  setActiveSlotPicker,
  smartAutoFillLineup,
  addCourt,
  moveCourtTimeSlot,
  removeCourt,
  handleSwapTap,
  isDarkMode,
  theme,
  ui
}: LineupTabProps) {
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const subsSectionRef = useRef<HTMLElement | null>(null);

  const m = activeTeam.matchInfo;
  const { cardSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;

  useEffect(() => {
    setSwapSource(null);
    setOpenCourtMenuId(null);
    setIsAddMenuOpen(false);
  }, [activeTeam.id, setSwapSource, setOpenCourtMenuId]);

  useEffect(() => {
    if (!isAddMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setIsAddMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsAddMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isAddMenuOpen]);

  useEffect(() => {
    if (!openCourtMenuId) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-court-menu]')) {
        setOpenCourtMenuId(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [openCourtMenuId, setOpenCourtMenuId]);

  const sortedSubs = [...subs].sort((a, b) => {
    const sa = playerStats[a.id] || { totalPlayed: 0, timesOut: 0 };
    const sb = playerStats[b.id] || { totalPlayed: 0, timesOut: 0 };
    if (sb.timesOut !== sa.timesOut) return sb.timesOut - sa.timesOut;
    return sa.totalPlayed - sb.totalPlayed;
  });

  const waves: Array<{ wave: TimeSlot; title: string; time: string; courts: Court[] }> = (
    ['1st Hr', '2nd Hr'] as TimeSlot[]
  )
    .map((wave) => {
      const waveCourts = activeTeam.courts.filter((c) => c.timeSlot === wave);
      const allDoubles = waveCourts.length > 0 && waveCourts.every((c) => c.type !== 'Singles');
      const allSingles = waveCourts.length > 0 && waveCourts.every((c) => c.type === 'Singles');
      const baseHour = wave === '1st Hr' ? '1st Hour' : '2nd Hour';
      const title = allDoubles
        ? `${baseHour} · Doubles`
        : allSingles
          ? `${baseHour} · Singles`
          : baseHour;
      return {
        wave,
        title,
        time: wave === '1st Hr' ? m.doublesTime : m.singlesTime,
        courts: waveCourts
      };
    })
    .filter((g) => g.courts.length > 0);

  const srcCourt = swapSource ? activeTeam.courts.find((c) => c.id === swapSource.courtId) : null;
  const srcPlayer =
    swapSource && srcCourt
      ? activeTeam.players.find((p) => p.id === srcCourt.slots[swapSource.slotIdx]) || null
      : null;

  return (
    <div className="space-y-3.5">
      {/* TOP TOOLBAR */}
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={smartAutoFillLineup} {...btnProps('primary', 'md', 'whitespace-nowrap shrink-0')}>
          <Sparkles className="w-4 h-4" />
          <span>Auto-Fill</span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => subsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            aria-label={`Jump to Subs section (${sortedSubs.length})`}
            {...btnProps('secondary', 'sm', 'tabular-nums whitespace-nowrap shrink-0')}
          >
            Subs ({sortedSubs.length})
          </button>

          <div ref={addMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsAddMenuOpen((o) => !o)}
              aria-label="Lineup match options"
              aria-haspopup="menu"
              aria-expanded={isAddMenuOpen}
              {...btnProps('secondary', 'icon')}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {isAddMenuOpen && (
              <div role="menu" className={`absolute right-0 top-11 w-44 rounded-xl border shadow-lg py-1 z-30 ${cardSurface}`}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsAddMenuOpen(false);
                    addCourt('Doubles');
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-sm font-bold hover:bg-slate-500/10"
                >
                  + Add Doubles
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsAddMenuOpen(false);
                    addCourt('Singles');
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-sm font-bold hover:bg-slate-500/10"
                >
                  + Add Singles
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ACTIVE SWAP BANNER */}
      {swapSource && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-400/40 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-amber-600 dark:text-amber-300 truncate">
            Tap another slot to swap{srcPlayer ? ` ${srcPlayer.name}` : ''}
          </span>
          <button type="button" onClick={() => setSwapSource(null)} {...btnProps('secondary', 'sm', 'shrink-0')}>
            Cancel
          </button>
        </div>
      )}

      {/* REFINED VERTICAL MATCH CARDS (SIDE-BY-SIDE WAVES ON WIDE SCREENS) */}
      <div className={`grid grid-cols-1 ${waves.length > 1 ? 'lg:grid-cols-2' : 'lg:max-w-2xl lg:mx-auto lg:w-full'} gap-3.5 lg:gap-5 items-start`}>
        {waves.map((group) => (
          <section key={group.wave} className="space-y-2.5 min-w-0">
            <div className="flex items-center justify-between px-1">
              <h2 className={`text-xs font-extrabold uppercase tracking-wider ${subtleText}`}>{group.title}</h2>
              {group.time && <span className={`text-xs font-bold tabular-nums ${subtleText}`}>{group.time}</span>}
            </div>

            {group.courts.map((court) => {
              const targetSlot: TimeSlot = court.timeSlot === '1st Hr' ? '2nd Hr' : '1st Hr';
              const targetTime = (targetSlot === '1st Hr' ? m.doublesTime : m.singlesTime).trim();
              const moveLabel = targetTime
                ? `Move to ${targetTime}`
                : targetSlot === '1st Hr'
                  ? 'Move to 1st Hour'
                  : 'Move to 2nd Hour';

              return (
                <div key={court.id} className={`rounded-2xl border shadow-sm p-3.5 relative ${cardSurface}`}>
                  <div className={`flex items-center justify-between gap-2 pb-1.5 border-b ${borderLineClass}`}>
                    <span
                      className="text-xs font-black uppercase tracking-wide"
                      style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                    >
                      {court.label}
                    </span>

                    <div data-court-menu className="relative shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenCourtMenuId((id) => (id === court.id ? null : court.id));
                        }}
                        aria-label={`Court options for ${court.label}`}
                        aria-haspopup="menu"
                        aria-expanded={openCourtMenuId === court.id}
                        className={`w-10 h-10 -mr-1.5 rounded-full flex items-center justify-center transition ${
                          isDarkMode
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-400 hover:text-slate-900 hover:bg-slate-200/70'
                        }`}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                      {openCourtMenuId === court.id && (
                        <div role="menu" className={`absolute right-0 top-10 w-44 rounded-xl border shadow-lg py-1 z-30 ${cardSurface}`}>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => moveCourtTimeSlot(court.id, targetSlot)}
                            className="w-full px-3.5 py-2.5 text-left text-sm font-semibold hover:bg-slate-500/10 whitespace-nowrap"
                          >
                            {moveLabel}
                          </button>
                          <div className={`my-1 border-t ${borderLineClass}`} />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => removeCourt(court.id)}
                            className="w-full px-3.5 py-2.5 text-left text-sm font-semibold text-rose-500 hover:bg-rose-500/10"
                          >
                            Remove Match
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                <div className={`divide-y ${dividerClass}`}>
                  {court.slots.map((pid, idx) => {
                    const player = activeTeam.players.find((pl) => pl.id === pid);
                    const pStat = player ? playerStats[player.id] || { totalPlayed: 0, timesOut: 0 } : null;
                    const isSwapSelected =
                      swapSource && swapSource.courtId === court.id && swapSource.slotIdx === idx;
                    return (
                      <div key={idx} className="py-1.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (isViewOnlyMode) return showToast('View-Only Mode is active');
                            if (swapSource) {
                              handleSwapTap(court.id, idx);
                            } else {
                              setActiveSlotPicker({ courtId: court.id, slotIdx: idx });
                            }
                          }}
                          className={`flex-1 min-w-0 min-h-[48px] px-2 -ml-2 rounded-xl text-left flex flex-col justify-center transition ${
                            isSwapSelected
                              ? 'bg-amber-400/20 ring-2 ring-amber-400'
                              : isDarkMode
                                ? 'hover:bg-slate-800/70'
                                : 'hover:bg-slate-100/80'
                          }`}
                        >
                          {player && pStat ? (
                            <>
                              <div className="flex items-baseline gap-1.5 min-w-0">
                                <span className="text-[15px] font-extrabold leading-snug truncate">{player.name}</span>
                                {player.gender && (
                                  <span className={`text-xs font-bold shrink-0 ${subtleText}`}>{player.gender}</span>
                                )}
                              </div>
                              <span className={`text-xs font-medium tabular-nums mt-0.5 ${subtleText}`}>
                                Played {pStat.totalPlayed} · Out {pStat.timesOut}
                              </span>
                            </>
                          ) : (
                            <span className="text-sm font-bold text-amber-600 dark:text-amber-300">
                              + Assign player
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSwapTap(court.id, idx)}
                          aria-label={`Swap ${player ? player.name : 'open spot'}`}
                          aria-pressed={Boolean(isSwapSelected)}
                          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition ${
                            isSwapSelected
                              ? 'shadow-sm'
                              : isDarkMode
                                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                : 'text-slate-400 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                          style={
                            isSwapSelected
                              ? { backgroundColor: theme.dark900, color: theme.accent400 }
                              : undefined
                          }
                        >
                          <ArrowLeftRight className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
                </div>
              );
            })}
          </section>
        ))}
      </div>

      {/* SUBS SECTION BELOW SINGLES */}
      <section ref={subsSectionRef} className="space-y-2.5 scroll-mt-20">
        <div className="flex items-center justify-between px-1">
          <h2 className={`text-xs font-extrabold uppercase tracking-wider ${subtleText}`}>
            Subs ({sortedSubs.length})
          </h2>
          {sortedSubs.length > 0 && (
            <span className={`text-xs font-semibold ${subtleText}`}>Available · Unassigned</span>
          )}
        </div>

        <div className={`rounded-2xl border shadow-sm overflow-hidden divide-y ${dividerClass} ${cardSurface}`}>
          {sortedSubs.length === 0 ? (
            <div className={`px-3.5 py-3 text-sm font-semibold ${subtleText}`}>
              All available players assigned
            </div>
          ) : (
            sortedSubs.map((sub) => {
              const sStat = playerStats[sub.id] || { totalPlayed: 0, timesOut: 0 };
              return (
                <div key={sub.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <span className="text-[15px] font-extrabold leading-snug break-words">{sub.name}</span>
                    {sub.gender && (
                      <span className={`text-xs font-bold shrink-0 ${subtleText}`}>{sub.gender}</span>
                    )}
                  </div>
                  <span className={`text-xs font-medium tabular-nums shrink-0 ${subtleText}`}>
                    Played {sStat.totalPlayed} · Out {sStat.timesOut}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
