import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AppTheme } from '../types';
import { ChevronRight, HelpCircle, X } from './Icons';

interface JttHelpTipProps {
  title: string;
  body: string;
  align?: 'left' | 'right';
  isDarkMode: boolean;
  theme: AppTheme;
  onOpenFullGuide?: () => void;
}

export function JttHelpTip({
  title,
  body,
  align = 'left',
  isDarkMode,
  theme,
  onOpenFullGuide
}: JttHelpTipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }

    const updatePosition = () => {
      const btn = buttonRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const margin = 16;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(304, Math.max(220, vw - margin * 2));
      const preferredLeft = align === 'right' ? rect.right - width : rect.left;
      const left = Math.max(margin, Math.min(preferredLeft, vw - width - margin));
      const estimatedHeight = popoverRef.current?.offsetHeight || 176;
      const belowTop = rect.bottom + 8;
      let top = belowTop;
      if (belowTop + estimatedHeight > vh - margin) {
        const aboveTop = rect.top - 8 - estimatedHeight;
        top = aboveTop >= margin ? aboveTop : Math.max(margin, vh - estimatedHeight - margin);
      }
      setCoords({ top, left, width });
    };

    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-flex items-center">
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`Explain ${title}`}
        aria-expanded={open}
        className={`w-8 h-8 -my-1.5 rounded-full inline-flex items-center justify-center transition focus-visible:outline-2 focus-visible:outline-offset-2 ${
          open
            ? isDarkMode
              ? 'bg-slate-700 text-white'
              : 'bg-slate-200 text-slate-900'
            : isDarkMode
              ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
        }`}
      >
        <HelpCircle className="w-4 h-4" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={title}
            onClick={(e) => e.stopPropagation()}
            style={
              coords
                ? { top: coords.top, left: coords.left, width: coords.width }
                : { top: -9999, left: -9999, width: 288 }
            }
            className={`fixed z-50 rounded-2xl border p-3.5 shadow-2xl text-left normal-case tracking-normal ${
              isDarkMode
                ? 'bg-slate-900 border-slate-700 text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-extrabold leading-snug">{title}</div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close tip"
                className={`w-8 h-8 -mt-1.5 -mr-1.5 rounded-full inline-flex items-center justify-center shrink-0 transition ${
                  isDarkMode
                    ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                    : 'text-slate-400 hover:text-slate-800 hover:bg-slate-100'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p
              className={`mt-1.5 text-xs font-medium leading-relaxed ${
                isDarkMode ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {body}
            </p>
            {onOpenFullGuide && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenFullGuide();
                }}
                className="mt-2.5 min-h-[36px] text-xs font-extrabold inline-flex items-center gap-1 hover:underline"
                style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
              >
                <span>Open JTT Quick Guide</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
