import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { AppTheme, Court, CourtType, Player, PlayerStats, SlotRef, Team, TimeSlot, UiStyles } from '../types';
import { ArrowLeftRight, Lock, MoreHorizontal, Sparkles, Unlock } from './Icons';

export type LineupDragSource =
  | { kind: 'slot'; courtId: string; slotIdx: number }
  | { kind: 'sub'; playerId: string };

export type LineupDropTarget =
  | { kind: 'slot'; courtId: string; slotIdx: number }
  | { kind: 'subs' };

interface ActiveDragState {
  source: LineupDragSource;
  playerName: string;
  playerGender: string;
  x: number;
  y: number;
  target: LineupDropTarget | null;
}

interface PendingDragInfo {
  pointerId: number;
  startX: number;
  startY: number;
  source: LineupDragSource;
  playerName: string;
  playerGender: string;
  timerId: number;
}

const HOLD_DELAY_MS = 220;
const MOVE_CANCEL_PX = 10;

interface LineupTabProps {
  activeTeam: Team;
  playerStats: Record<string, PlayerStats>;
  subs: Player[];
  swapSource: SlotRef | null;
  setSwapSource: (slot: SlotRef | null) => void;
  openCourtMenuId: string | null;
  setOpenCourtMenuId: React.Dispatch<React.SetStateAction<string | null>>;
  isViewOnlyMode: boolean;
  isLineupLocked: boolean;
  onToggleLineupLock: () => void;
  showToast: (msg: string) => void;
  setActiveSlotPicker: (slot: SlotRef | null) => void;
  smartAutoFillLineup: () => void;
  addCourt: (type?: CourtType) => void;
  moveCourtTimeSlot: (courtId: string, targetSlot: TimeSlot) => void;
  removeCourt: (courtId: string) => void;
  handleSwapTap: (courtId: string, slotIdx: number) => void;
  onLineupDrop: (source: LineupDragSource, target: LineupDropTarget) => void;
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
  isLineupLocked,
  onToggleLineupLock,
  showToast,
  setActiveSlotPicker,
  smartAutoFillLineup,
  addCourt,
  moveCourtTimeSlot,
  removeCourt,
  handleSwapTap,
  onLineupDrop,
  isDarkMode,
  theme,
  ui
}: LineupTabProps) {
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [dragState, setDragState] = useState<ActiveDragState | null>(null);
  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const subsSectionRef = useRef<HTMLElement | null>(null);

  const pendingDragRef = useRef<PendingDragInfo | null>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const justDraggedRef = useRef(false);
  const autoScrollRafRef = useRef<number | null>(null);
  const onLineupDropRef = useRef(onLineupDrop);
  onLineupDropRef.current = onLineupDrop;

  const m = activeTeam.matchInfo;
  const { cardSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;

  const findDropTarget = (x: number, y: number, source: LineupDragSource): LineupDropTarget | null => {
    const els =
      typeof document.elementsFromPoint === 'function'
        ? document.elementsFromPoint(x, y)
        : [document.elementFromPoint(x, y)].filter((el): el is Element => Boolean(el));

    for (const el of els) {
      if (!(el instanceof HTMLElement)) continue;
      const slotEl = el.closest<HTMLElement>('[data-drop-slot="true"]');
      if (slotEl) {
        const courtId = slotEl.dataset.courtId;
        const slotIdx = Number(slotEl.dataset.slotIdx);
        if (courtId && !Number.isNaN(slotIdx)) {
          if (source.kind === 'slot' && source.courtId === courtId && source.slotIdx === slotIdx) {
            return null;
          }
          return { kind: 'slot', courtId, slotIdx };
        }
      }
      const subsEl = el.closest<HTMLElement>('[data-drop-subs="true"]');
      if (subsEl) {
        if (source.kind === 'sub') return null;
        return { kind: 'subs' };
      }
    }
    return null;
  };

  const cleanupDragRef = useRef<() => void>(() => {});

  useEffect(() => {
    const stopAutoScroll = () => {
      if (autoScrollRafRef.current !== null) {
        window.cancelAnimationFrame(autoScrollRafRef.current);
        autoScrollRafRef.current = null;
      }
    };

    const preventTouchScroll = (e: TouchEvent) => {
      if (activeDragRef.current) {
        e.preventDefault();
      }
    };

    const tickAutoScroll = () => {
      const current = activeDragRef.current;
      if (!current) {
        autoScrollRafRef.current = null;
        return;
      }
      const topZone = 112;
      const bottomZone = window.innerHeight - 135;
      let delta = 0;
      if (current.y < topZone) {
        delta = -Math.max(2, Math.round(((topZone - current.y) / topZone) * 11));
      } else if (current.y > bottomZone) {
        delta = Math.max(2, Math.round(((current.y - bottomZone) / 135) * 11));
      }
      if (delta !== 0) {
        window.scrollBy(0, delta);
        const nextTarget = findDropTarget(current.x, current.y, current.source);
        const prevTarget = current.target;
        const changed =
          prevTarget?.kind !== nextTarget?.kind ||
          (prevTarget?.kind === 'slot' &&
            nextTarget?.kind === 'slot' &&
            (prevTarget.courtId !== nextTarget.courtId || prevTarget.slotIdx !== nextTarget.slotIdx));
        if (changed) {
          const updated = { ...current, target: nextTarget };
          activeDragRef.current = updated;
          setDragState(updated);
        }
      }
      autoScrollRafRef.current = window.requestAnimationFrame(tickAutoScroll);
    };

    const cleanupAll = () => {
      if (pendingDragRef.current) {
        window.clearTimeout(pendingDragRef.current.timerId);
        pendingDragRef.current = null;
      }
      stopAutoScroll();
      activeDragRef.current = null;
      activePointerIdRef.current = null;
      setDragState(null);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerCancel);
      window.removeEventListener('touchmove', preventTouchScroll);
      window.removeEventListener('keydown', onWindowKeyDown);
      document.body.style.userSelect = '';
    };

    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (activeDragRef.current || pendingDragRef.current)) {
        cleanupAll();
      }
    };

    const onWindowPointerMove = (e: PointerEvent) => {
      if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;

      if (pendingDragRef.current && !activeDragRef.current) {
        const dx = e.clientX - pendingDragRef.current.startX;
        const dy = e.clientY - pendingDragRef.current.startY;
        if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) {
          cleanupAll();
        }
        return;
      }

      const active = activeDragRef.current;
      if (!active) return;

      const target = findDropTarget(e.clientX, e.clientY, active.source);
      const updated: ActiveDragState = {
        ...active,
        x: e.clientX,
        y: e.clientY,
        target
      };
      activeDragRef.current = updated;
      setDragState(updated);
    };

    const onWindowPointerUp = (e: PointerEvent) => {
      if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;

      const active = activeDragRef.current;
      if (active) {
        justDraggedRef.current = true;
        window.setTimeout(() => {
          justDraggedRef.current = false;
        }, 120);
        const finalTarget = findDropTarget(e.clientX, e.clientY, active.source);
        const src = active.source;
        cleanupAll();
        if (finalTarget) {
          onLineupDropRef.current(src, finalTarget);
        }
        return;
      }

      cleanupAll();
    };

    const onWindowPointerCancel = () => {
      cleanupAll();
    };

    cleanupDragRef.current = cleanupAll;

    // Expose starter via ref helper stored below
    startDragTrackingRef.current = (
      pointerId: number,
      startX: number,
      startY: number,
      source: LineupDragSource,
      playerName: string,
      playerGender: string
    ) => {
      cleanupAll();
      activePointerIdRef.current = pointerId;

      const timerId = window.setTimeout(() => {
        const pending = pendingDragRef.current;
        if (!pending) return;
        pendingDragRef.current = null;

        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(15);
          } catch {
            // Ignore vibration restrictions
          }
        }

        document.body.style.userSelect = 'none';
        window.addEventListener('touchmove', preventTouchScroll, { passive: false });

        const initial: ActiveDragState = {
          source: pending.source,
          playerName: pending.playerName,
          playerGender: pending.playerGender,
          x: pending.startX,
          y: pending.startY,
          target: null
        };
        activeDragRef.current = initial;
        setDragState(initial);
        autoScrollRafRef.current = window.requestAnimationFrame(tickAutoScroll);
      }, HOLD_DELAY_MS);

      pendingDragRef.current = {
        pointerId,
        startX,
        startY,
        source,
        playerName,
        playerGender,
        timerId
      };

      window.addEventListener('pointermove', onWindowPointerMove);
      window.addEventListener('pointerup', onWindowPointerUp);
      window.addEventListener('pointercancel', onWindowPointerCancel);
      window.addEventListener('keydown', onWindowKeyDown);
    };

    return () => {
      cleanupAll();
    };
  }, []);

  const startDragTrackingRef = useRef<
    (
      pointerId: number,
      startX: number,
      startY: number,
      source: LineupDragSource,
      playerName: string,
      playerGender: string
    ) => void
  >(() => {});

  useEffect(() => {
    setSwapSource(null);
    setOpenCourtMenuId(null);
    setIsAddMenuOpen(false);
    cleanupDragRef.current();
  }, [activeTeam.id, setSwapSource, setOpenCourtMenuId]);

  useEffect(() => {
    if (isLineupLocked) {
      setIsAddMenuOpen(false);
      cleanupDragRef.current();
    }
  }, [isLineupLocked]);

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

  const handleStartHoldDrag = (
    e: ReactPointerEvent<HTMLElement>,
    source: LineupDragSource,
    playerName: string,
    playerGender: string
  ) => {
    if (isLineupLocked || isViewOnlyMode || swapSource) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    startDragTrackingRef.current(e.pointerId, e.clientX, e.clientY, source, playerName, playerGender);
  };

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

  const getDragHintLabel = (): string => {
    if (!dragState) return '';
    const target = dragState.target;
    if (!target) {
      return dragState.source.kind === 'sub' ? 'Drop on a court spot' : 'Drop on a spot or Subs';
    }
    if (target.kind === 'subs') return 'Drop to move to Subs';
    const targetCourt = activeTeam.courts.find((c) => c.id === target.courtId);
    if (!targetCourt) return 'Drop to place';
    const targetPid = targetCourt.slots[target.slotIdx];
    const targetPlayer = targetPid ? activeTeam.players.find((p) => p.id === targetPid) : null;
    if (targetPlayer) return `Swap with ${targetPlayer.name}`;
    return `Move to ${targetCourt.label}`;
  };

  const isDraggingOverSubs = dragState?.target?.kind === 'subs';
  const isDraggingFromSlot = dragState?.source.kind === 'slot';

  return (
    <div className="space-y-3.5">
      {/* TOP TOOLBAR */}
      <div className="flex items-center justify-between gap-2">
        {isLineupLocked ? (
          <div
            className={`min-h-[38px] px-3 py-1.5 rounded-full border inline-flex items-center gap-1.5 text-xs font-extrabold ${
              isDarkMode
                ? 'bg-slate-900 border-slate-700 text-slate-200'
                : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }} />
            <span className="truncate">Lineup Locked</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={smartAutoFillLineup}
            {...btnProps('primary', 'md', 'whitespace-nowrap shrink-0')}
          >
            <Sparkles className="w-4 h-4" />
            <span>Auto-Fill</span>
          </button>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleLineupLock}
            aria-pressed={isLineupLocked}
            aria-label={isLineupLocked ? 'Unlock lineup' : 'Lock lineup'}
            {...btnProps(isLineupLocked ? 'primary' : 'secondary', 'sm', 'whitespace-nowrap shrink-0')}
          >
            {isLineupLocked ? (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>Unlock</span>
              </>
            ) : (
              <>
                <Unlock className="w-3.5 h-3.5" />
                <span>Lock</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => subsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            aria-label={`Jump to Subs section (${sortedSubs.length})`}
            {...btnProps('secondary', 'sm', 'tabular-nums whitespace-nowrap shrink-0')}
          >
            Subs ({sortedSubs.length})
          </button>

          {!isLineupLocked && (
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
          )}
        </div>
      </div>

      {/* ACTIVE SWAP BANNER */}
      {swapSource && !isLineupLocked && (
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

                    {!isLineupLocked && (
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
                    )}
                  </div>

                  <div className={`divide-y ${dividerClass}`}>
                    {court.slots.map((pid, idx) => {
                      const player = activeTeam.players.find((pl) => pl.id === pid);
                      const pStat = player ? playerStats[player.id] || { totalPlayed: 0, timesOut: 0 } : null;
                      const isSwapSelected =
                        swapSource && swapSource.courtId === court.id && swapSource.slotIdx === idx;
                      const isDragSource =
                        dragState?.source.kind === 'slot' &&
                        dragState.source.courtId === court.id &&
                        dragState.source.slotIdx === idx;
                      const isDropTarget =
                        dragState?.target?.kind === 'slot' &&
                        dragState.target.courtId === court.id &&
                        dragState.target.slotIdx === idx;

                      return (
                        <div
                          key={idx}
                          data-drop-slot="true"
                          data-court-id={court.id}
                          data-slot-idx={idx}
                          className="py-1"
                        >
                          <div
                            className="-mx-1.5 px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 transition-all"
                            style={
                              isDropTarget
                                ? {
                                    backgroundColor: isDarkMode
                                      ? `${theme.accent400}22`
                                      : `${theme.dark900}12`,
                                    boxShadow: `inset 0 0 0 2px ${
                                      isDarkMode ? theme.accent400 : theme.dark900
                                    }`
                                  }
                                : isDragSource
                                  ? {
                                      backgroundColor: isDarkMode
                                        ? 'rgba(251, 191, 36, 0.16)'
                                        : 'rgba(245, 158, 11, 0.14)',
                                      boxShadow: isDarkMode
                                        ? 'inset 0 0 0 2px #FBBF24'
                                        : 'inset 0 0 0 2px #D97706'
                                    }
                                  : undefined
                            }
                          >
                            <button
                              type="button"
                              onPointerDown={(e) => {
                                if (player) {
                                  handleStartHoldDrag(
                                    e,
                                    { kind: 'slot', courtId: court.id, slotIdx: idx },
                                    player.name,
                                    player.gender || ''
                                  );
                                }
                              }}
                              onContextMenu={(e) => {
                                if (!isLineupLocked && player) e.preventDefault();
                              }}
                              onClick={() => {
                                if (justDraggedRef.current) return;
                                if (isViewOnlyMode) return showToast('View-Only Mode is active');
                                if (isLineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
                                if (swapSource) {
                                  handleSwapTap(court.id, idx);
                                } else {
                                  setActiveSlotPicker({ courtId: court.id, slotIdx: idx });
                                }
                              }}
                              className={`flex-1 min-w-0 min-h-[48px] px-1.5 py-0.5 rounded-xl text-left flex flex-col justify-center select-none transition ${
                                isSwapSelected
                                  ? 'bg-amber-400/20 ring-2 ring-amber-400 px-2.5'
                                  : isLineupLocked
                                    ? 'cursor-default'
                                    : isDragSource || isDropTarget
                                      ? ''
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
                              ) : isLineupLocked ? (
                                <span className={`text-sm font-semibold ${subtleText}`}>Open</span>
                              ) : (
                                <span className="text-sm font-bold text-amber-600 dark:text-amber-300">
                                  + Assign player
                                </span>
                              )}
                            </button>

                            {!isLineupLocked && (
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
                            )}
                          </div>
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

      {/* SUBS SECTION BELOW SINGLES (ALSO A DROP TARGET TO UNASSIGN) */}
      <section ref={subsSectionRef} data-drop-subs="true" className="space-y-2.5 scroll-mt-20">
        <div className="flex items-center justify-between px-1 gap-2">
          <h2 className={`text-xs font-extrabold uppercase tracking-wider ${subtleText}`}>
            Subs ({sortedSubs.length})
          </h2>
          {isDraggingFromSlot ? (
            <span
              className="text-xs font-extrabold"
              style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
            >
              Drop here to move to Subs
            </span>
          ) : (
            sortedSubs.length > 0 && (
              <span className={`text-xs font-semibold ${subtleText}`}>
                {isLineupLocked ? 'Available · Unassigned' : 'Hold & drag to a court'}
              </span>
            )
          )}
        </div>

        <div
          className={`rounded-2xl border shadow-sm overflow-hidden divide-y transition-all ${dividerClass} ${cardSurface}`}
          style={
            isDraggingOverSubs
              ? {
                  borderColor: isDarkMode ? theme.accent400 : theme.dark900,
                  backgroundColor: isDarkMode ? `${theme.accent400}1A` : `${theme.dark900}0D`,
                  boxShadow: `0 0 0 2px ${isDarkMode ? theme.accent400 : theme.dark900}`
                }
              : isDraggingFromSlot
                ? {
                    borderStyle: 'dashed',
                    borderColor: isDarkMode ? `${theme.accent400}80` : `${theme.dark900}66`
                  }
                : undefined
          }
        >
          {sortedSubs.length === 0 ? (
            <div className={`px-3.5 py-3 text-sm font-semibold ${subtleText}`}>
              {isDraggingFromSlot ? 'Drop player here to move to Subs' : 'All available players assigned'}
            </div>
          ) : (
            sortedSubs.map((sub) => {
              const sStat = playerStats[sub.id] || { totalPlayed: 0, timesOut: 0 };
              const isSubBeingDragged =
                dragState?.source.kind === 'sub' && dragState.source.playerId === sub.id;

              return (
                <div key={sub.id} className="px-1.5 py-1">
                  <div
                    onPointerDown={(e) => {
                      handleStartHoldDrag(
                        e,
                        { kind: 'sub', playerId: sub.id },
                        sub.name,
                        sub.gender || ''
                      );
                    }}
                    onContextMenu={(e) => {
                      if (!isLineupLocked) e.preventDefault();
                    }}
                    className={`px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 select-none transition-all ${
                      isLineupLocked ? '' : 'cursor-grab active:cursor-grabbing'
                    }`}
                    style={
                      isSubBeingDragged
                        ? {
                            backgroundColor: isDarkMode
                              ? 'rgba(251, 191, 36, 0.16)'
                              : 'rgba(245, 158, 11, 0.14)',
                            boxShadow: isDarkMode
                              ? 'inset 0 0 0 2px #FBBF24'
                              : 'inset 0 0 0 2px #D97706'
                          }
                        : undefined
                    }
                  >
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
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* PINNED TOP DRAG STATUS BAR */}
      {dragState && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-0 top-[calc(3.5rem+env(safe-area-inset-top))] z-40 px-3.5 lg:px-6 pt-2 pointer-events-none"
        >
          <div
            className="max-w-lg lg:max-w-5xl mx-auto px-3.5 py-2.5 rounded-2xl border shadow-xl flex items-center justify-between gap-3"
            style={{
              backgroundColor: theme.dark900,
              borderColor: `${theme.accent400}88`,
              color: '#FFFFFF'
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0 animate-pulse"
                style={{ backgroundColor: theme.accent400 }}
              />
              <span className="text-xs font-extrabold truncate">
                {dragState.playerName}
                {dragState.playerGender ? ` (${dragState.playerGender})` : ''}
              </span>
            </div>
            <span
              className="text-xs font-black shrink-0 truncate max-w-[55%]"
              style={{ color: theme.accent400 }}
            >
              {getDragHintLabel()}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
