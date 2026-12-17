import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { MatchHistoryEntry } from '../../types';
import {
  formatLoggedAttribution,
  isLoggedByOtherCoach,
  isRecentlyLoggedMatch
} from '../../utils/teamHelpers';
import { ChevronRight, Trash } from '../Icons';

const SWIPE_REVEAL_PX = 88;
const SWIPE_OPEN_THRESHOLD = 44;

export interface SwipeableHistoryRowProps {
  match: MatchHistoryEntry;
  currentUserUid?: string | null;
  isCurrentWeekMatch?: boolean;
  isOpen: boolean;
  onOpen: (matchId: string) => void;
  onClose: () => void;
  onEdit: (match: MatchHistoryEntry) => void;
  onDelete: (matchId: string) => void;
  isWorkspaceOwner?: boolean;
  isDarkMode: boolean;
}

export function SwipeableHistoryRow({
  match,
  currentUserUid,
  isCurrentWeekMatch = false,
  isOpen,
  onOpen,
  onClose,
  onEdit,
  onDelete,
  isWorkspaceOwner = true,
  isDarkMode
}: SwipeableHistoryRowProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseOffset: number;
    locked: 'x' | 'y' | null;
    width: number;
  } | null>(null);
  const didDragRef = useRef(false);
  const offsetRef = useRef(0);

  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const isRecent = isCurrentWeekMatch || isRecentlyLoggedMatch(match);
  const otherCoach = isLoggedByOtherCoach(match, currentUserUid);
  const hasAttribution = Boolean(match.loggedByName || match.loggedByUid || match.loggedAtMs);
  const attributionText = hasAttribution ? formatLoggedAttribution(match, currentUserUid) : '';

  useEffect(() => {
    if (!isDragging) {
      const target = isOpen ? -SWIPE_REVEAL_PX : 0;
      offsetRef.current = target;
      setOffsetX(target);
    }
  }, [isOpen, isDragging]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isWorkspaceOwner) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const width = rowRef.current?.offsetWidth || 320;
    didDragRef.current = false;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffset: isOpen ? -SWIPE_REVEAL_PX : 0,
      locked: null,
      width
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;

    if (!st.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        st.locked = 'y';
        return;
      }
      st.locked = 'x';
      didDragRef.current = true;
      setIsDragging(true);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }

    if (st.locked !== 'x') return;
    const rawOffset = st.baseOffset + dx;
    const clamped = Math.min(0, Math.max(-SWIPE_REVEAL_PX - 24, rawOffset));
    offsetRef.current = clamped;
    setOffsetX(clamped);
  };

  const finishDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (st.locked !== 'x') {
      setIsDragging(false);
      return;
    }

    setIsDragging(false);
    const finalOffset = offsetRef.current;

    if (finalOffset <= -SWIPE_OPEN_THRESHOLD) {
      offsetRef.current = -SWIPE_REVEAL_PX;
      setOffsetX(-SWIPE_REVEAL_PX);
      onOpen(match.id);
    } else {
      offsetRef.current = 0;
      setOffsetX(0);
      if (isOpen) onClose();
    }
  };

  const uniquePlayerCount = new Set(
    (match.entries || []).map((e) => e.playerId).filter(Boolean)
  ).size;

  const rowSummary = (
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-1.5 flex-wrap">
        {match.result && (
          <span
            className={`px-2 py-0.5 rounded-md text-xs font-black ${
              match.result === 'W'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : match.result === 'L'
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
            }`}
          >
            {match.result}
            {match.scoreSummary ? ` ${match.scoreSummary}` : ''}
          </span>
        )}
        <span className="text-sm font-extrabold break-words">vs {match.opponent || 'Opponent'}</span>
        {isRecent && (
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tracking-wide ${
              otherCoach
                ? isDarkMode
                  ? 'bg-sky-500/15 text-sky-300'
                  : 'bg-sky-50 text-sky-700'
                : isDarkMode
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            This week
          </span>
        )}
      </div>
      <div className={`text-xs mt-0.5 tabular-nums ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
        {match.date} · {match.homeAway || 'Home'} · {uniquePlayerCount} player
        {uniquePlayerCount === 1 ? '' : 's'}
      </div>
      {attributionText && (
        <div
          className={`text-xs font-semibold mt-0.5 tabular-nums ${
            otherCoach
              ? isDarkMode
                ? 'text-sky-300'
                : 'text-sky-700'
              : isRecent
                ? isDarkMode
                  ? 'text-emerald-300/90'
                  : 'text-emerald-700'
                : isDarkMode
                  ? 'text-slate-400'
                  : 'text-slate-500'
          }`}
        >
          {attributionText}
        </div>
      )}
    </div>
  );

  if (!isWorkspaceOwner) {
    return (
      <button
        type="button"
        onClick={() => onEdit(match)}
        aria-label={`View match details vs ${match.opponent || 'Opponent'} on ${match.date}`}
        className={`w-full min-h-[56px] py-3 pr-1 flex items-center justify-between gap-2 text-left transition ${
          isDarkMode
            ? 'bg-slate-900 md:bg-surface-dark-abyss hover:bg-slate-800/80'
            : 'bg-white hover:bg-slate-50'
        }`}
      >
        {rowSummary}
        <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" />
      </button>
    );
  }

  return (
    <div ref={rowRef} className="relative overflow-hidden select-none">
      {/* REVEALED DELETE BACKDROP */}
      <div
        className={`absolute inset-0 flex items-center justify-end bg-rose-500 transition-opacity ${
          offsetX < 0 || isOpen || isDragging ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onFocus={() => {
            if (!isOpen) onOpen(match.id);
          }}
          onBlur={(e) => {
            if (isOpen && !rowRef.current?.contains(e.relatedTarget as Node | null)) {
              onClose();
            }
          }}
          onClick={() => {
            onClose();
            onDelete(match.id);
          }}
          aria-label={`Delete match vs ${match.opponent || 'Opponent'} on ${match.date}`}
          className="h-full px-5 flex items-center justify-center gap-1.5 text-white text-xs font-black uppercase tracking-wide active:bg-rose-700 transition"
          style={{ minWidth: `${SWIPE_REVEAL_PX}px` }}
        >
          <Trash className="w-4 h-4" />
          <span>Delete</span>
        </button>
      </div>

      {/* DRAGGABLE FOREGROUND ROW */}
      <div
        role="button"
        tabIndex={0}
        aria-label={`View match details vs ${match.opponent || 'Opponent'} on ${match.date}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onEdit(match);
          }
        }}
        onClick={() => {
          if (didDragRef.current) return;
          if (isOpen) {
            onClose();
            return;
          }
          onEdit(match);
        }}
        className={`relative py-3 pr-1 flex items-center justify-between gap-2 touch-pan-y cursor-pointer ${
          isDarkMode ? 'bg-slate-900 md:bg-surface-dark-abyss hover:bg-slate-800' : 'bg-white hover:bg-slate-50'
        } ${isDragging ? '' : 'transition-transform duration-200 ease-out'}`}
        style={{ transform: `translateX(${offsetX}px)` }}
      >
        {rowSummary}
        <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" />
      </div>
    </div>
  );
}
