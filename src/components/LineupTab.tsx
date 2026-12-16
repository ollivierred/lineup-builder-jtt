import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { AppTheme, Court, CourtType, MatchplayPreset, Player, PlayerStats, SlotRef, Team, TimeSlot, UiStyles } from '../types';
import { DEFAULT_MATCHPLAY_PRESET } from '../constants';
import {
  formatPlayerHistorySummary,
  isTeamInPracticeMode,
  splitCourtSides,
  type CourtSetupConfig
} from '../utils/teamHelpers';
import {
  PRACTICE_ROUND_SLOTS,
  formatPracticeRoundStamp,
  formatPracticeScheduleLine,
  formatRoundDuration,
  formatWarmupWindow,
  getPracticePoolByes,
  getPracticePoolNames,
  getPracticeRoundLabel,
  getPracticeRoundTimes,
  getPracticeSlotTime,
  hasAssignedMatchplayPlayers,
  hasPracticePoolStructure
} from '../utils/practicePools';
import { Check, History, Lock, MessageSquare, MoreHorizontal, Sparkles } from './Icons';
import { JttHelpTip } from './JttHelpTip';
import { MatchSetupModal } from './MatchSetupModal';
import { MatchplayStagingView } from './MatchplayStagingView';
import { PlayerHistoryModal } from './PlayerHistoryModal';
import { PracticePoolsModal } from './PracticePoolsModal';
import { TennisCourtSvg } from './TennisCourtSvg';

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
  inCount: number;
  playerStats: Record<string, PlayerStats>;
  subs: Player[];
  swapSource: SlotRef | null;
  setSwapSource: (slot: SlotRef | null) => void;
  openCourtMenuId: string | null;
  setOpenCourtMenuId: React.Dispatch<React.SetStateAction<string | null>>;
  isLineupLocked: boolean;
  onToggleLineupLock: () => void;
  showToast: (msg: string) => void;
  setActiveSlotPicker: (slot: SlotRef | null) => void;
  smartAutoFillLineup: (practiceOptions?: {
    poolStyle?: 'by-squad' | 'mix-all';
    defaultFormat?: 'Doubles' | 'Singles';
    targetGroupCount?: number | null;
    preferredGroupSize?: number;
    maxCourts?: number;
    rebuildFromScratch?: boolean;
  }) => void;
  addCourt: (type?: CourtType) => void;
  configureCourts: (config: CourtSetupConfig, options?: { autoFillAfter?: boolean }) => void;
  applyPracticePools?: (
    updatedPlayers: Player[],
    poolFormats: Record<string, 'Doubles' | 'Singles'>
  ) => void;
  clearPracticeLineup?: () => void;
  matchplayPreset?: MatchplayPreset;
  onUpdateMatchplayPreset?: (patch: Partial<MatchplayPreset>) => void;
  onUpdateRoundCount?: (count: 1 | 2 | 3) => void;
  onOpenCheckIn?: () => void;
  isWorkspaceOwner?: boolean;
  moveCourtTimeSlot: (courtId: string, targetSlot: TimeSlot) => void;
  toggleCourtDefault: (courtId: string) => void;
  removeCourt: (courtId: string) => void;
  handleSwapTap: (courtId: string, slotIdx: number) => void;
  onLineupDrop: (source: LineupDragSource, target: LineupDropTarget) => void;
  onOpenJttGuide?: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function LineupTab({
  activeTeam,
  inCount,
  playerStats,
  subs,
  swapSource,
  setSwapSource,
  openCourtMenuId,
  setOpenCourtMenuId,
  isLineupLocked,
  onToggleLineupLock,
  showToast,
  setActiveSlotPicker,
  smartAutoFillLineup,
  addCourt,
  configureCourts,
  applyPracticePools,
  clearPracticeLineup,
  matchplayPreset,
  onUpdateMatchplayPreset,
  onUpdateRoundCount,
  onOpenCheckIn,
  isWorkspaceOwner = true,
  moveCourtTimeSlot,
  toggleCourtDefault,
  removeCourt,
  handleSwapTap,
  onLineupDrop,
  onOpenJttGuide,
  isDarkMode,
  theme,
  ui
}: LineupTabProps) {
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isMatchSetupOpen, setIsMatchSetupOpen] = useState(false);
  const [isPoolsModalOpen, setIsPoolsModalOpen] = useState(false);
  const [matchplayTargetGroups, setMatchplayTargetGroups] = useState<number | null>(null);
  const [dragState, setDragState] = useState<ActiveDragState | null>(null);
  const addMenuRef = useRef<HTMLDivElement | null>(null);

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
    setIsMatchSetupOpen(false);
    setIsPoolsModalOpen(false);
    setMatchplayTargetGroups(null);
    cleanupDragRef.current();
  }, [activeTeam.id, setSwapSource, setOpenCourtMenuId]);

  useEffect(() => {
    setMatchplayTargetGroups(null);
  }, [matchplayPreset?.maxCourts, matchplayPreset?.defaultFormat]);

  useEffect(() => {
    if (isLineupLocked) {
      setIsAddMenuOpen(false);
      setIsMatchSetupOpen(false);
      setIsPoolsModalOpen(false);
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
    if (isLineupLocked || swapSource) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    startDragTrackingRef.current(e.pointerId, e.clientX, e.clientY, source, playerName, playerGender);
  };

  const sortedSubs = [...subs].sort((a, b) => {
    const sa = playerStats[a.id] || { totalPlayed: 0, timesOut: 0 };
    const sb = playerStats[b.id] || { totalPlayed: 0, timesOut: 0 };
    if (sb.timesOut !== sa.timesOut) return sb.timesOut - sa.timesOut;
    return sa.totalPlayed - sb.totalPlayed;
  });

  const isPractice = isTeamInPracticeMode(activeTeam);
  const activeMatchplayPreset = matchplayPreset || DEFAULT_MATCHPLAY_PRESET;
  const practiceHasPools = isPractice && hasPracticePoolStructure(activeTeam);
  const practicePoolNames = practiceHasPools ? getPracticePoolNames(activeTeam) : [];
  const practiceTimes = isPractice ? getPracticeRoundTimes(activeTeam) : null;
  const hasAssignedMatchplay = isPractice && hasAssignedMatchplayPlayers(activeTeam);
  const showMatchplayStaging = isPractice && !isLineupLocked && !hasAssignedMatchplay;

  const handlePrimaryAutoFill = () => {
    if (!isPractice) {
      smartAutoFillLineup();
      return;
    }
    smartAutoFillLineup({
      poolStyle: activeMatchplayPreset.poolStyle === 'mix-all' ? 'mix-all' : 'by-squad',
      defaultFormat: activeMatchplayPreset.defaultFormat === 'Singles' ? 'Singles' : 'Doubles',
      targetGroupCount: matchplayTargetGroups,
      preferredGroupSize: activeMatchplayPreset.preferredGroupSize ?? 4,
      maxCourts: activeMatchplayPreset.maxCourts ?? 0,
      rebuildFromScratch: showMatchplayStaging
    });
  };

  const waves: Array<{
    key: string;
    wave?: TimeSlot;
    poolName?: string;
    title: string;
    subtitle?: string;
    shortFormat: string;
    time: string;
    courts: Court[];
  }> =
    practiceHasPools && practicePoolNames.length > 0
      ? [
          ...practicePoolNames
            .map((poolName) => {
              const poolCourts = activeTeam.courts
                .filter((c) => (c.poolName || '').trim() === poolName)
                .sort(
                  (a, b) =>
                    PRACTICE_ROUND_SLOTS.indexOf(a.timeSlot) -
                    PRACTICE_ROUND_SLOTS.indexOf(b.timeSlot)
                );
              if (poolCourts.length === 0) return null;
              const courtNums = Array.from(
                new Set(
                  poolCourts
                    .map((c) => c.label.split('·')[0]?.trim() || c.label.trim())
                    .filter(Boolean)
                )
              );
              const poolPlayerCount = activeTeam.players.filter(
                (p) => p.status === 'in' && (p.practicePool || '').trim() === poolName
              ).length;
              const countLabel =
                poolPlayerCount > 0
                  ? `${poolPlayerCount} players`
                  : `${poolCourts.length} rounds`;
              return {
                key: `pool:${poolName}`,
                poolName,
                title: courtNums.length > 0 ? `${poolName} · ${courtNums.join(' & ')}` : poolName,
                subtitle: countLabel,
                shortFormat: poolName,
                time: countLabel,
                courts: poolCourts
              };
            })
            .filter((g): g is NonNullable<typeof g> => Boolean(g)),
          ...(() => {
            const unpooled = activeTeam.courts
              .filter((c) => !c.poolName?.trim())
              .sort(
                (a, b) =>
                  PRACTICE_ROUND_SLOTS.indexOf(a.timeSlot) -
                  PRACTICE_ROUND_SLOTS.indexOf(b.timeSlot)
              );
            if (unpooled.length === 0) return [];
            return [
              {
                key: 'pool:open',
                title: 'Open Courts',
                shortFormat: 'Open',
                time: '',
                courts: unpooled
              }
            ];
          })()
        ]
      : (PRACTICE_ROUND_SLOTS as readonly TimeSlot[])
          .map((wave) => {
            const waveCourts = activeTeam.courts.filter((c) => c.timeSlot === wave);
            const hasDoubles = waveCourts.some((c) => c.type !== 'Singles');
            const hasSingles = waveCourts.some((c) => c.type === 'Singles');
            const baseHour = isPractice
              ? getPracticeRoundLabel(wave)
              : wave === '1st Hr'
                ? '1st Hour'
                : wave === '2nd Hr'
                  ? '2nd Hour'
                  : '3rd Hour';
            const shortFormat =
              hasDoubles && hasSingles
                ? 'Doubles/Singles'
                : hasDoubles
                  ? 'Doubles'
                  : hasSingles
                    ? 'Singles'
                    : baseHour;
            const title = isPractice
              ? `${baseHour} · ${shortFormat}`
              : hasDoubles && hasSingles
                ? `${baseHour} · Doubles/Singles`
                : hasDoubles
                  ? `${baseHour} · Doubles`
                  : hasSingles
                    ? `${baseHour} · Singles`
                    : baseHour;
            const time = isPractice
              ? formatPracticeRoundStamp(activeTeam, wave, waveCourts[0])
              : wave === '1st Hr'
                ? m.doublesTime
                : m.singlesTime;
            return {
              key: `wave:${wave}`,
              wave,
              title,
              shortFormat,
              time,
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

  const filledCourtsCount = activeTeam.courts.filter(
    (c) => Boolean(c.isDefaulted) || (c.slots.length > 0 && c.slots.every(Boolean))
  ).length;
  const isLineupComplete = activeTeam.courts.length > 0 && filledCourtsCount === activeTeam.courts.length;

  return (
    <div className="lg:flex-1 flex flex-col gap-3.5 md:gap-4 phone-landscape:gap-2.5 lg:gap-0 min-h-0">
      {/* TOP TOOLBAR BAR (EDGE-TO-EDGE ON DESKTOP lg+) */}
      <div
        className={`relative z-[25] shrink-0 flex items-center justify-between gap-3 lg:px-6 xl:px-8 lg:py-3.5 lg:border-b ${
          isDarkMode
            ? 'lg:bg-[#0F1B2E] lg:border-slate-800 lg:text-white'
            : 'lg:bg-white lg:border-slate-200 lg:text-slate-900'
        }`}
      >
        {/* Mobile & tablet portrait left CTA (< lg) + Desktop left Match Context */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="lg:hidden flex items-center gap-1.5">
            {isLineupLocked ? (
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider px-1 ${subtleText}`}
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Lineup Locked</span>
              </div>
            ) : showMatchplayStaging ? (
              <div className="flex items-center gap-2 min-w-0 px-0.5">
                <span className="text-sm font-black tracking-tight truncate">Lineup Setup</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold tracking-tight border shrink-0 ${
                    isDarkMode
                      ? 'bg-teal-500/15 border-teal-400/35 text-teal-200'
                      : 'bg-teal-50 border-teal-200 text-teal-800'
                  }`}
                >
                  Matchplay
                </span>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handlePrimaryAutoFill}
                  {...btnProps(
                    isPractice || !isLineupComplete ? 'primary' : 'secondary',
                    isPractice ? 'sm' : 'md',
                    isPractice
                      ? 'whitespace-nowrap shrink-0 min-h-[40px] px-3'
                      : 'whitespace-nowrap shrink-0'
                  )}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {isPractice
                      ? practiceHasPools
                        ? 'Shuffle Groups'
                        : `Build ${practiceTimes?.roundCount ?? 3} ${(practiceTimes?.roundCount ?? 3) === 1 ? 'Round' : 'Rounds'}`
                      : 'Auto-Fill'}
                  </span>
                </button>
                {isPractice && (
                  <button
                    type="button"
                    onClick={() => setIsPoolsModalOpen(true)}
                    aria-label="Edit matchplay groups"
                    {...btnProps(
                      'secondary',
                      'sm',
                      'whitespace-nowrap shrink-0 min-h-[40px] px-2.5 tabular-nums'
                    )}
                  >
                    {practicePoolNames.length > 0
                      ? `Groups (${practicePoolNames.length})`
                      : 'Edit Groups'}
                  </button>
                )}
              </>
            )}
          </div>

          <div className="hidden lg:flex items-center gap-2.5 min-w-0">
            <h2 className="text-base font-black tracking-tight truncate">{activeTeam.name}</h2>
            {isPractice && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold tracking-tight border shrink-0 ${
                  isDarkMode
                    ? 'bg-teal-500/15 border-teal-400/35 text-teal-200'
                    : 'bg-teal-50 border-teal-200 text-teal-800'
                }`}
              >
                Matchplay
              </span>
            )}
            <span
              className={`text-xs font-semibold truncate tabular-nums ${
                isDarkMode ? 'text-slate-300' : 'text-slate-500'
              }`}
            >
              {isPractice
                ? formatPracticeScheduleLine(activeTeam)
                : m.opponent
                  ? `vs ${m.opponent}`
                  : 'Lineup Board'}
              {!isPractice && (m.doublesTime || m.singlesTime)
                ? ` · ${[m.doublesTime, m.singlesTime].filter(Boolean).join(' / ')}`
                : ''}
              {!isPractice
                ? ` · ${filledCourtsCount}/${activeTeam.courts.length} ${activeTeam.courts.length === 1 ? 'Match' : 'Matches'} Filled`
                : ''}
            </span>
          </div>
        </div>

        {/* Right Actions: Lock / Unlock + Overflow Menu (Desktop also includes Auto-Fill) */}
        <div className="flex items-center gap-2 shrink-0">
          {!isLineupLocked && !showMatchplayStaging && (
            <div className="hidden lg:flex items-center gap-2">
              {isPractice && (
                <button
                  type="button"
                  onClick={() => setIsPoolsModalOpen(true)}
                  aria-label="Edit matchplay groups"
                  {...btnProps('secondary', 'sm', 'whitespace-nowrap shrink-0 tabular-nums')}
                >
                  {practicePoolNames.length > 0
                    ? `Edit Groups (${practicePoolNames.length})`
                    : 'Edit Groups'}
                </button>
              )}
              <button
                type="button"
                onClick={handlePrimaryAutoFill}
                {...btnProps(
                  isPractice || !isLineupComplete ? 'primary' : 'secondary',
                  'sm',
                  'whitespace-nowrap shrink-0'
                )}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isPractice
                    ? practiceHasPools
                      ? 'Shuffle Groups'
                      : `Build ${practiceTimes?.roundCount ?? 3} ${(practiceTimes?.roundCount ?? 3) === 1 ? 'Round' : 'Rounds'}`
                    : 'Auto-Fill'}
                </span>
              </button>
            </div>
          )}

          {!showMatchplayStaging && (
            <button
              type="button"
              onClick={onToggleLineupLock}
              aria-pressed={isLineupLocked}
              aria-label={isLineupLocked ? 'Unlock to edit lineup' : 'Save and lock lineup'}
              {...btnProps(
                isLineupLocked ? 'secondary' : isLineupComplete ? 'primary' : 'secondary',
                'sm',
                'whitespace-nowrap shrink-0 min-h-[40px] lg:min-h-[34px] px-3.5 lg:px-3'
              )}
            >
              {isLineupLocked ? (
                <>
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Edit</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>Done</span>
                </>
              )}
            </button>
          )}

          <div ref={addMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsAddMenuOpen((o) => !o)}
              aria-label="Lineup options"
              aria-haspopup="menu"
              aria-expanded={isAddMenuOpen}
              {...btnProps('secondary', 'icon')}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {isAddMenuOpen && (
              <div role="menu" className={`absolute right-0 top-11 w-52 rounded-xl border shadow-lg py-1 z-30 ${cardSurface}`}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsAddMenuOpen(false);
                    setIsHistoryOpen(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-sm font-bold hover:bg-slate-500/10 flex items-center gap-2"
                >
                  <History className="w-3.5 h-3.5 opacity-75 shrink-0" />
                  <span>Player History</span>
                </button>
                {!isLineupLocked && (
                  <>
                    <div className={`my-1 border-t ${borderLineClass}`} />
                    {!isPractice && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsAddMenuOpen(false);
                          setIsMatchSetupOpen(true);
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-sm font-bold hover:bg-slate-500/10"
                      >
                        Program Matches…
                      </button>
                    )}
                    {isPractice && !showMatchplayStaging && clearPracticeLineup && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsAddMenuOpen(false);
                          setMatchplayTargetGroups(null);
                          clearPracticeLineup();
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-sm font-bold hover:bg-slate-500/10"
                      >
                        Reset to Setup View
                      </button>
                    )}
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
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ACTIVE SWAP BANNER */}
      {swapSource && !isLineupLocked && (
        <div className="shrink-0 lg:px-6 xl:px-8 lg:py-2.5 lg:border-b lg:border-amber-400/30 rounded-2xl lg:rounded-none bg-amber-500/15 border lg:border-0 border-amber-400/40 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-amber-700 dark:text-amber-300 truncate">
            Tap another slot to swap{srcPlayer ? ` ${srcPlayer.name}` : ''}
          </span>
          <button type="button" onClick={() => setSwapSource(null)} {...btnProps('secondary', 'sm', 'shrink-0')}>
            Cancel
          </button>
        </div>
      )}

      {/* MAIN FULL-HEIGHT WORKSPACE */}
      <div
        className={`flex-1 flex flex-col gap-4 lg:gap-0 lg:grid lg:grid-cols-12 ${
          showMatchplayStaging ? '' : `lg:divide-x ${dividerClass}`
        }`}
      >
        {/* LEFT COLS: WAVE-BANDED EQUAL-HEIGHT COURT GRID (OR MATCHPLAY STAGING SETUP VIEW) */}
        <div
          className={`${showMatchplayStaging ? 'lg:col-span-12' : 'lg:col-span-9'} flex flex-col gap-4 lg:gap-0 lg:divide-y ${dividerClass} ${
            isDarkMode ? 'lg:bg-[#0B1424]' : 'lg:bg-white'
          }`}
        >
          {/* Practice Mode 3-Column Summary Strip: Warmup, Rounds, Each Round */}
          {isPractice && practiceTimes && (
            <div
              className={`rounded-2xl lg:rounded-none border lg:border-0 overflow-hidden ${cardSurface} lg:bg-transparent`}
            >
              <div
                className={`grid grid-cols-[minmax(0,1.45fr)_minmax(0,0.8fr)_minmax(0,1fr)] sm:grid-cols-3 divide-x ${dividerClass}`}
              >
                {[
                  {
                    label: 'Warmup',
                    value: formatWarmupWindow(practiceTimes.warmup) || '—'
                  },
                  {
                    label: 'Rounds',
                    value: String(practiceTimes.roundCount)
                  },
                  {
                    label: 'Each Round',
                    value: formatRoundDuration(practiceTimes.roundDurationMinutes)
                  }
                ].map((slot) => (
                  <div key={slot.label} className="px-2.5 py-2.5 text-center min-w-0">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${subtleText}`}>
                      {slot.label}
                    </div>
                    <div className="mt-0.5 text-xs font-extrabold tabular-nums truncate">
                      {slot.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showMatchplayStaging ? (
            <MatchplayStagingView
              activeTeam={activeTeam}
              matchplayPreset={activeMatchplayPreset}
              targetGroupCount={matchplayTargetGroups}
              onChangeTargetGroupCount={setMatchplayTargetGroups}
              onUpdateMatchplayPreset={onUpdateMatchplayPreset}
              onUpdateRoundCount={onUpdateRoundCount}
              onBuildOrderOfPlay={handlePrimaryAutoFill}
              onCustomizeGroups={() => setIsPoolsModalOpen(true)}
              onOpenCheckIn={onOpenCheckIn}
              isWorkspaceOwner={isWorkspaceOwner}
              isDarkMode={isDarkMode}
              theme={theme}
              ui={ui}
            />
          ) : (
            waves.map((group) => (
            <section
              key={group.key}
              className="flex flex-col gap-2.5 md:gap-3.5 lg:gap-4 xl:gap-5 lg:p-5 xl:p-8 min-w-0"
            >
              <div className="flex items-center justify-between gap-3 px-1 lg:px-0 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className={`text-xs font-extrabold uppercase tracking-[0.14em] ${subtleText}`}>
                    {group.title}
                  </h3>
                  {!isPractice && group.wave === '1st Hr' && (
                    <JttHelpTip
                      title="1st Hr, 2nd Hr & Split Hour"
                      body="Doubles play Hour 1 and Singles play Hour 2 (one court per player per hour). With 3 IN, Auto-Fill splits hours; tap ••• on a court to default."
                      align="left"
                      isDarkMode={isDarkMode}
                      theme={theme}
                      onOpenFullGuide={onOpenJttGuide}
                    />
                  )}
                  {!group.poolName && (
                    <span className={`hidden md:inline text-xs font-semibold tabular-nums ${subtleText}`}>
                      · {group.subtitle || `${group.courts.length} ${group.courts.length === 1 ? 'Court' : 'Courts'}`}
                    </span>
                  )}
                </div>
                {group.time && (
                  <span className={`text-xs font-semibold tabular-nums shrink-0 ${subtleText}`}>{group.time}</span>
                )}
              </div>

              <div
                className={`grid grid-cols-1 gap-3 md:gap-4 phone-landscape:gap-3 xl:gap-5 items-start ${
                  group.courts.length === 1
                    ? 'md:grid-cols-1 md:max-w-xl'
                    : group.courts.length >= 3
                      ? 'md:grid-cols-2 phone-landscape:grid-cols-2 2xl:grid-cols-3'
                      : 'md:grid-cols-2 phone-landscape:grid-cols-2'
                }`}
              >
                {group.courts.map((court) => {
                  const isSingles = court.type === 'Singles';
                  const isDefaulted = Boolean(court.isDefaulted);
                  const isFilled = !isDefaulted && court.slots.length > 0 && court.slots.every(Boolean);
                  const { isHeadToHead, sideSize } = splitCourtSides(court, activeTeam);
                  const targetSlot: TimeSlot = isPractice
                    ? court.timeSlot === '1st Hr'
                      ? '2nd Hr'
                      : court.timeSlot === '2nd Hr'
                        ? '3rd Hr'
                        : '1st Hr'
                    : court.timeSlot === '1st Hr'
                      ? '2nd Hr'
                      : '1st Hr';
                  const targetTime = isPractice
                    ? getPracticeSlotTime(activeTeam, targetSlot)
                    : (targetSlot === '1st Hr' ? m.doublesTime : m.singlesTime).trim();
                  const moveLabel = isPractice
                    ? `Move to ${getPracticeRoundLabel(targetSlot)} (${targetTime})`
                    : targetTime
                      ? `Move to ${targetTime}`
                      : targetSlot === '1st Hr'
                        ? 'Move to 1st Hour'
                        : 'Move to 2nd Hour';
                  const courtHeading = practiceHasPools
                    ? formatPracticeRoundStamp(activeTeam, court.timeSlot, court)
                    : court.label;

                  return (
                    <div
                      key={court.id}
                      className={`relative rounded-2xl border p-3.5 md:p-4 phone-landscape:p-3 flex flex-col transition ${cardSurface} ${
                        isHeadToHead
                          ? ''
                          : isSingles
                            ? 'md:min-h-[156px] phone-landscape:min-h-0'
                            : 'md:min-h-[228px] phone-landscape:min-h-0'
                      } ${
                        isDefaulted
                          ? isDarkMode
                            ? 'border-rose-500/35 bg-rose-950/20 lg:bg-rose-950/20 lg:border-rose-500/35'
                            : 'border-rose-300/80 bg-rose-50/40 lg:bg-rose-50/40 lg:border-rose-300/80'
                          : isDarkMode
                            ? 'lg:bg-[#0F1B2E] lg:border-slate-800'
                            : 'lg:bg-[#F8FAFC] lg:border-slate-200/90'
                      }`}
                    >
                      {/* Court Header Strip with Regulation Mini Court */}
                      <div className={`relative z-20 flex items-center justify-between gap-2 pb-2.5 border-b ${borderLineClass}`}>
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            aria-hidden="true"
                            className={`hidden md:block w-[36px] h-[20px] xl:w-[44px] xl:h-[24px] rounded-[4px] overflow-hidden border shrink-0 ${
                              isDefaulted ? 'opacity-45' : ''
                            } ${isDarkMode ? 'border-white/15' : 'border-black/15'}`}
                          >
                            <TennisCourtSvg
                              courtType={court.type}
                              isDarkMode={isDarkMode}
                              className="w-full h-full"
                            />
                          </div>
                          <span
                            className="text-xs xl:text-sm font-black uppercase tracking-wide whitespace-nowrap truncate"
                            style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                          >
                            {courtHeading}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`text-[11px] font-black uppercase tracking-wide ${
                              isDefaulted
                                ? isDarkMode
                                  ? 'text-rose-400'
                                  : 'text-rose-600'
                                : isFilled
                                  ? isDarkMode
                                    ? 'hidden md:inline text-emerald-400'
                                    : 'hidden md:inline text-emerald-700'
                                  : isDarkMode
                                    ? 'hidden md:inline text-amber-300'
                                    : 'hidden md:inline text-amber-700'
                            }`}
                          >
                            {isDefaulted ? 'Defaulted' : isFilled ? 'Filled' : 'Open'}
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
                                className={`w-8 h-8 -mr-1.5 rounded-full flex items-center justify-center transition ${
                                  isDarkMode
                                    ? 'text-slate-400 hover:text-white hover:bg-white/10'
                                    : 'text-slate-400 hover:text-slate-900 hover:bg-slate-200/70'
                                }`}
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                              {openCourtMenuId === court.id && (
                                <div role="menu" className={`absolute right-0 top-9 w-48 rounded-xl border shadow-lg py-1 z-30 ${cardSurface}`}>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => moveCourtTimeSlot(court.id, targetSlot)}
                                    className="w-full px-3.5 py-2.5 text-left text-sm font-semibold hover:bg-slate-500/10 whitespace-nowrap"
                                  >
                                    {moveLabel}
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => toggleCourtDefault(court.id)}
                                    className={`w-full px-3.5 py-2.5 text-left text-sm font-semibold whitespace-nowrap ${
                                      isDefaulted
                                        ? isDarkMode
                                          ? 'text-emerald-400 hover:bg-emerald-500/10'
                                          : 'text-emerald-700 hover:bg-emerald-500/10'
                                        : isDarkMode
                                          ? 'text-amber-300 hover:bg-amber-500/10'
                                          : 'text-amber-700 hover:bg-amber-500/10'
                                    }`}
                                  >
                                    {isDefaulted ? 'Clear Default' : 'Mark Defaulted'}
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
                      </div>

                      {/* Player Slot Rows or Defaulted Notice */}
                      {isDefaulted ? (
                        <div className="relative z-10 flex-1 flex flex-col items-start justify-center gap-2.5 py-3">
                          <div className="space-y-0.5">
                            <div
                              className={`text-sm font-extrabold ${
                                isDarkMode ? 'text-rose-300' : 'text-rose-700'
                              }`}
                            >
                              Match Defaulted
                            </div>
                            <p className={`text-xs font-medium leading-snug ${subtleText}`}>
                              No players assigned — will appear as Default in messages.
                            </p>
                          </div>
                          {!isLineupLocked && (
                            <button
                              type="button"
                              onClick={() => toggleCourtDefault(court.id)}
                              {...btnProps('secondary', 'sm')}
                            >
                              Clear Default
                            </button>
                          )}
                        </div>
                      ) : (
                      (() => {
                        const renderSlotRow = (pid: string, idx: number) => {
                          const player = activeTeam.players.find((pl) => pl.id === pid);
                          const pStat = player ? playerStats[player.id] : undefined;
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
                              className={isPractice ? 'py-0.5' : 'py-1.5'}
                            >
                              <div
                                className={`-mx-1 px-1.5 ${isPractice ? 'py-0.5' : 'py-1.5'} rounded-xl flex items-center justify-between gap-1.5 transition-all`}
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
                                    if (isLineupLocked) return showToast('Lineup is locked — tap Edit to make changes');
                                    if (swapSource) {
                                      handleSwapTap(court.id, idx);
                                    } else {
                                      setActiveSlotPicker({ courtId: court.id, slotIdx: idx });
                                    }
                                  }}
                                  className={`flex-1 min-w-0 ${isPractice ? 'min-h-[42px]' : 'min-h-[48px]'} px-1 py-0.5 rounded-xl text-left flex flex-col justify-center select-none transition ${
                                    isSwapSelected
                                      ? 'bg-amber-400/20 ring-2 ring-amber-400 px-2'
                                      : isLineupLocked
                                        ? 'cursor-default'
                                        : isDragSource || isDropTarget
                                          ? ''
                                          : isDarkMode
                                            ? 'hover:bg-white/5'
                                            : 'hover:bg-white'
                                  }`}
                                >
                                  {player ? (
                                    <>
                                      <div className="flex items-baseline justify-between gap-2 min-w-0">
                                        <div className="flex items-baseline gap-x-1.5 min-w-0">
                                          <span className="text-sm xl:text-[15px] font-bold leading-snug truncate">
                                            {player.name}
                                          </span>
                                          {player.gender && (
                                            <span className={`text-xs font-semibold shrink-0 ${subtleText}`}>
                                              {player.gender}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                      {player.availabilityWindow && player.availabilityWindow !== 'full' && (
                                        <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                                          <span className="text-[11px] font-bold text-sky-600 dark:text-sky-300 shrink-0">
                                            {player.availabilityWindow} only
                                          </span>
                                        </div>
                                      )}
                                      {!isPractice && (
                                        <span className={`text-xs font-medium tabular-nums mt-0.5 ${subtleText}`}>
                                          {formatPlayerHistorySummary(pStat)}
                                        </span>
                                      )}
                                      {player.rsvpNote && (
                                        <span
                                          className={`mt-1.5 inline-flex items-start gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-semibold leading-snug max-w-full ${
                                            isDarkMode
                                              ? 'bg-amber-500/12 border-amber-400/30 text-amber-100'
                                              : 'bg-amber-50 border-amber-200 text-amber-950'
                                          }`}
                                        >
                                          <MessageSquare
                                            className={`w-3 h-3 shrink-0 mt-0.5 ${
                                              isDarkMode ? 'text-amber-300' : 'text-amber-600'
                                            }`}
                                          />
                                          <span className="break-words">&ldquo;{player.rsvpNote}&rdquo;</span>
                                        </span>
                                      )}
                                    </>
                                  ) : isLineupLocked ? (
                                    <span className={`text-sm font-semibold ${subtleText}`}>Open</span>
                                  ) : (
                                    <span className="text-sm font-bold text-amber-700 dark:text-amber-300">
                                      + Assign player
                                    </span>
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        };

                        if (isHeadToHead) {
                          const sideASlots = court.slots.slice(0, sideSize);
                          const sideBSlots = court.slots.slice(sideSize);
                          const roundByes =
                            group.poolName && practiceHasPools
                              ? getPracticePoolByes(activeTeam, group.poolName, court.timeSlot)
                              : [];
                          return (
                            <div className="relative z-10 flex-1 flex flex-col justify-center">
                              <div className={`divide-y ${dividerClass}`}>
                                {sideASlots.map((pid, localIdx) => renderSlotRow(pid, localIdx))}
                              </div>
                              <div className="my-0.5 flex items-center gap-2.5 select-none" aria-hidden="true">
                                <div className={`flex-1 h-px ${isDarkMode ? 'bg-slate-800' : 'bg-slate-200'}`} />
                                <span
                                  className={`text-[10px] font-extrabold uppercase tracking-[0.18em] ${subtleText}`}
                                >
                                  vs
                                </span>
                                <div className={`flex-1 h-px ${isDarkMode ? 'bg-slate-800' : 'bg-slate-200'}`} />
                              </div>
                              <div className={`divide-y ${dividerClass}`}>
                                {sideBSlots.map((pid, localIdx) =>
                                  renderSlotRow(pid, sideSize + localIdx)
                                )}
                              </div>
                              {roundByes.length > 0 && (
                                <div
                                  className={`mt-2 pt-2 border-t flex items-baseline justify-between gap-2 text-xs ${borderLineClass}`}
                                >
                                  <span className={`text-[11px] font-bold uppercase tracking-wider shrink-0 ${subtleText}`}>
                                    Bye
                                  </span>
                                  <span className={`font-semibold text-right truncate ${subtleText}`}>
                                    {roundByes.map((b) => b.name).join(', ')}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        }

                        return (
                          <div className={`relative z-10 flex-1 flex flex-col justify-center divide-y ${dividerClass}`}>
                            {court.slots.map((pid, idx) => renderSlotRow(pid, idx))}
                          </div>
                        );
                      })()
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))
          )}
        </div>

        {/* RIGHT COLS: BENCH / SUBS DUGOUT TOWER ON DESKTOP (lg+) */}
        {!showMatchplayStaging && (
        <section
          data-drop-subs="true"
          className={`lg:col-span-3 min-w-0 scroll-mt-[calc(4.25rem+env(safe-area-inset-top))] lg:scroll-mt-4 phone-landscape:scroll-mt-4 flex flex-col rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none overflow-hidden transition-all ${cardSurface} ${
            isDarkMode ? 'lg:bg-[#0F1B2E] lg:text-white' : 'lg:bg-[#F4F6FA] lg:text-slate-900'
          }`}
          style={
            isDraggingOverSubs
              ? {
                  boxShadow: `inset 0 0 0 2px ${isDarkMode ? theme.accent400 : theme.dark900}`
                }
              : isDraggingFromSlot
                ? {
                    boxShadow: `inset 0 0 0 2px ${isDarkMode ? `${theme.accent400}88` : `${theme.dark900}66`}`
                  }
                : undefined
          }
        >
          <div
            className={`px-4 lg:px-6 py-3 lg:py-4 border-b flex items-center justify-between gap-2 shrink-0 ${borderLineClass} ${
              isDarkMode ? 'lg:border-white/10' : 'lg:border-slate-200'
            }`}
          >
            <div>
              <h3
                className={`text-xs font-extrabold uppercase tracking-[0.14em] ${subtleText} ${
                  isDarkMode ? 'lg:text-slate-400' : 'lg:text-slate-500'
                }`}
              >
                Bench · Subs ({sortedSubs.length})
              </h3>
              <p
                className={`hidden lg:block text-xs mt-0.5 ${
                  isDarkMode ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                {isDraggingFromSlot
                  ? 'Drop anywhere here to bench'
                  : isLineupLocked
                    ? 'Available · Unassigned'
                    : 'Hold & drag onto any court'}
              </p>
            </div>
            {isDraggingFromSlot && (
              <span
                className="text-xs font-extrabold shrink-0"
                style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
              >
                Drop here
              </span>
            )}
          </div>

          <div
            className={`flex-1 divide-y ${dividerClass} ${
              sortedSubs.length > 1
                ? 'md:divide-y-0 md:grid md:grid-cols-2 phone-landscape:divide-y-0 phone-landscape:grid phone-landscape:grid-cols-2 lg:block lg:divide-y'
                : ''
            } ${isDarkMode ? 'lg:divide-white/10' : 'lg:divide-slate-200/90'}`}
          >
            {sortedSubs.length === 0 ? (
              <div className={`px-4 lg:px-6 py-6 text-sm font-semibold ${subtleText}`}>
                {isDraggingFromSlot ? 'Drop player here to move to Subs' : 'All available players assigned'}
              </div>
            ) : (
              sortedSubs.map((sub, sIdx) => {
                const sStat = playerStats[sub.id];
                const isSubBeingDragged =
                  dragState?.source.kind === 'sub' && dragState.source.playerId === sub.id;

                return (
                  <div
                    key={sub.id}
                    className={`px-2 lg:px-3 py-1.5 ${
                      sortedSubs.length > 1
                        ? `md:border-b phone-landscape:border-b lg:border-b-0 ${sIdx % 2 === 0 ? 'md:border-r phone-landscape:border-r lg:border-r-0' : ''} ${borderLineClass}`
                        : ''
                    }`}
                  >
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
                        isLineupLocked
                          ? ''
                          : isDarkMode
                            ? 'cursor-grab active:cursor-grabbing hover:bg-white/10'
                            : 'cursor-grab active:cursor-grabbing hover:bg-slate-100 lg:hover:bg-white'
                      }`}
                      style={
                        isSubBeingDragged
                          ? {
                              backgroundColor: 'rgba(251, 191, 36, 0.16)',
                              boxShadow: 'inset 0 0 0 2px #FBBF24'
                            }
                          : undefined
                      }
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-x-1.5 min-w-0">
                          <span className="text-[15px] lg:text-sm font-extrabold leading-snug break-words">
                            {sub.name}
                          </span>
                          {sub.gender && (
                            <span className={`text-xs font-bold shrink-0 ${subtleText}`}>
                              {sub.gender}
                            </span>
                          )}
                        </div>
                        {sub.availabilityWindow && sub.availabilityWindow !== 'full' && (
                          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-sky-500/15 text-sky-700 dark:text-sky-300 shrink-0">
                              {sub.availabilityWindow} only
                            </span>
                          </div>
                        )}
                        {!isPractice && (
                          <span className={`block text-xs font-medium tabular-nums mt-0.5 ${subtleText}`}>
                            {formatPlayerHistorySummary(sStat)}
                          </span>
                        )}
                        {sub.rsvpNote && (
                          <span
                            className={`mt-1.5 inline-flex items-start gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-semibold leading-snug max-w-full ${
                              isDarkMode
                                ? 'bg-amber-500/12 border-amber-400/30 text-amber-100'
                                : 'bg-amber-50 border-amber-200 text-amber-950'
                            }`}
                          >
                            <MessageSquare
                              className={`w-3 h-3 shrink-0 mt-0.5 ${
                                isDarkMode ? 'text-amber-300' : 'text-amber-600'
                              }`}
                            />
                            <span className="break-words">&ldquo;{sub.rsvpNote}&rdquo;</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
        )}
      </div>

      {/* PINNED TOP DRAG STATUS BAR */}
      {dragState && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-0 phone-landscape:left-[calc(4rem+env(safe-area-inset-left))] lg:left-56 xl:left-64 top-[calc(3.5rem+env(safe-area-inset-top))] phone-landscape:top-2 lg:top-14 z-[45] px-3.5 md:px-6 xl:px-8 pt-2 phone-landscape:pt-0 lg:pt-0 pointer-events-none"
        >
          <div
            className="max-w-lg md:max-w-3xl phone-landscape:max-w-none lg:max-w-none mx-auto px-4 py-2.5 rounded-2xl border shadow-xl flex items-center justify-between gap-3"
            style={{
              backgroundColor: theme.dark900,
              borderColor: `${theme.accent400}88`,
              color: '#FFFFFF'
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0"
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
      {/* IN-LINEUP PLAYER MATCH HISTORY SHEET */}
      {isHistoryOpen && (
        <PlayerHistoryModal
          activeTeam={activeTeam}
          playerStats={playerStats}
          onClose={() => setIsHistoryOpen(false)}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}

      {/* PROGRAM MATCHES MODAL */}
      {isMatchSetupOpen && !isLineupLocked && (
        <MatchSetupModal
          activeTeam={activeTeam}
          inCount={inCount}
          onApply={configureCourts}
          onClose={() => setIsMatchSetupOpen(false)}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}

      {/* PRACTICE 3-ROUND POOLS MODAL */}
      {isPoolsModalOpen && isPractice && !isLineupLocked && applyPracticePools && (
        <PracticePoolsModal
          activeTeam={activeTeam}
          defaultPoolStyle={activeMatchplayPreset.poolStyle || 'by-squad'}
          defaultFormat={activeMatchplayPreset.defaultFormat === 'Singles' ? 'Singles' : 'Doubles'}
          preferredGroupSize={activeMatchplayPreset.preferredGroupSize ?? 4}
          maxCourts={activeMatchplayPreset.maxCourts ?? 0}
          initialTargetGroupCount={matchplayTargetGroups}
          onPoolStyleChange={(poolStyle) => onUpdateMatchplayPreset?.({ poolStyle })}
          onTargetGroupCountChange={setMatchplayTargetGroups}
          onApplyPools={applyPracticePools}
          onClose={() => setIsPoolsModalOpen(false)}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}
    </div>
  );
}
