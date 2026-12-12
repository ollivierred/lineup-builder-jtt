import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { MatchHistoryEntry } from '../../types';
import { ChevronRight, Trash } from '../Icons';

const SWIPE_REVEAL_PX = 88;
const SWIPE_OPEN_THRESHOLD = 44;

export interface SwipeableHistoryRowProps {
  match: MatchHistoryEntry;
  isOpen: boolean;
  onOpen: (matchId: string) => void;
  onClose: () => void;
  onEdit: (match: MatchHistoryEntry) => void;
  onDelete: (matchId: string) => void;
  isViewOnlyMode: boolean;
  isWorkspaceOwner?: boolean;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
}

export function SwipeableHistoryRow({
  match,
  isOpen,
  onOpen,
  onClose,
  onEdit,
  onDelete,
  isViewOnlyMode,
  isWorkspaceOwner = true,
  showToast,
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
      if (isViewOnlyMode) {
        dragRef.current = null;
        showToast('View-Only Mode is active');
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

  if (!isWorkspaceOwner) {
    return (
      <div
        className={`py-3 pr-1 flex items-center justify-between gap-2 ${
          isDarkMode ? 'bg-slate-900 md:bg-[#091220]' : 'bg-white'
        }`}
      >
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
          </div>
          <div className={`text-xs mt-0.5 tabular-nums ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {match.date} · {match.homeAway || 'Home'} ·{' '}
            {(() => {
              const uniqueCount = new Set(
                (match.entries || []).map((e) => e.playerId).filter(Boolean)
              ).size;
              return `${uniqueCount} player${uniqueCount === 1 ? '' : 's'}`;
            })()}
          </div>
        </div>
      </div>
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
          tabIndex={isViewOnlyMode ? -1 : 0}
          disabled={isViewOnlyMode}
          onFocus={() => {
            if (!isViewOnlyMode && !isOpen) onOpen(match.id);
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
        aria-label={`Edit match vs ${match.opponent || 'Opponent'} on ${match.date}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (isViewOnlyMode) {
              showToast('View-Only Mode is active');
            } else {
              onEdit(match);
            }
          }
        }}
        onClick={() => {
          if (didDragRef.current) return;
          if (isOpen) {
            onClose();
            return;
          }
          if (isViewOnlyMode) {
            showToast('View-Only Mode is active');
            return;
          }
          onEdit(match);
        }}
        className={`relative py-3 pr-1 flex items-center justify-between gap-2 touch-pan-y cursor-pointer ${
          isDarkMode ? 'bg-slate-900 md:bg-[#091220] hover:bg-slate-800' : 'bg-white hover:bg-slate-50'
        } ${isDragging ? '' : 'transition-transform duration-200 ease-out'}`}
        style={{ transform: `translateX(${offsetX}px)` }}
      >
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
          </div>
          <div className={`text-xs mt-0.5 tabular-nums ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {match.date} · {match.homeAway || 'Home'} ·{' '}
            {(() => {
              const uniqueCount = new Set(
                (match.entries || []).map((e) => e.playerId).filter(Boolean)
              ).size;
              return `${uniqueCount} player${uniqueCount === 1 ? '' : 's'}`;
            })()}
          </div>
        </div>
        <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" />
      </div>
    </div>
  );
}
