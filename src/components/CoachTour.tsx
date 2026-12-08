import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AppTheme, CheckInSubTab, ExportSubTab, StepId, UiStyles } from '../types';
import { ChevronLeft, ChevronRight, X } from './Icons';

export const COACH_TOUR_DONE_KEY = 'jtt_coach_tour_done_v1';

export const readCoachTourDone = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(COACH_TOUR_DONE_KEY) === '1';
  } catch {
    return false;
  }
};

export const writeCoachTourDone = (done: boolean): void => {
  if (typeof window === 'undefined') return;
  try {
    if (done) {
      window.localStorage.setItem(COACH_TOUR_DONE_KEY, '1');
    } else {
      window.localStorage.removeItem(COACH_TOUR_DONE_KEY);
    }
  } catch {
    // Ignore storage restriction errors
  }
};

export interface CoachTourStep {
  id: string;
  target: string;
  step: StepId;
  checkInSubTab?: CheckInSubTab;
  exportSubTab?: ExportSubTab;
  title: string;
  body: string;
}

export const COACH_TOUR_STEPS: CoachTourStep[] = [
  {
    id: 'home-overview',
    target: 'home-overview',
    step: 0,
    title: 'Your Match-Week Command Center',
    body: 'Start on Home each week to see what needs attention next—missing RSVPs, open courts, or unlogged scores. Tap any team card at the top to switch teams.'
  },
  {
    id: 'checkin-details',
    target: 'checkin-details',
    step: 1,
    checkInSubTab: 'details',
    title: 'Set Match Details & Home/Away',
    body: 'Enter the date, opponent, site, and times. Home matches track official game scores; Away matches automatically skip the scorecard.'
  },
  {
    id: 'checkin-rsvp',
    target: 'checkin-rsvp',
    step: 1,
    checkInSubTab: 'messages',
    title: 'Collect Availability in One Tap',
    body: 'Create a live Parent RSVP link and text it to families. Parents tap IN, OUT, or 1st/2nd Hr with zero login—their answers sync straight into Roll Call.'
  },
  {
    id: 'lineup-autofill',
    target: 'lineup-autofill',
    step: 2,
    title: 'Auto-Fill Courts Fairly',
    body: 'Tap Auto-Fill to rotate players fairly and honor 1st/2nd-hour limits. With only 3 players IN, it auto-splits hours—or tap ••• on a court to Mark Defaulted.'
  },
  {
    id: 'export-messages',
    target: 'export-messages',
    step: 3,
    exportSubTab: 'messages',
    title: 'Send Parent & Coach Texts',
    body: 'Switch between Parents (arrival time & subs) and Coaches (clean court matchups for the opposing captain). Home matches also track game scores in Scorecard.'
  },
  {
    id: 'home-reset',
    target: 'home-reset',
    step: 0,
    title: 'Log First, Then Reset Week',
    body: 'After match day, always Log Match first so your W/L/T record and player counts save to History. Then tap Reset Week to clear availability and courts for next week.'
  }
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const findVisibleTarget = (targetId: string): HTMLElement | null => {
  if (typeof document === 'undefined') return null;
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${targetId}"]`);
  for (const el of nodes) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 4 && rect.height > 4) {
      return el;
    }
  }
  return null;
};

interface CoachTourOverlayProps {
  isOpen: boolean;
  stepIndex: number;
  onStepChange: (nextIndex: number) => void;
  onFinish: () => void;
  onSkip: () => void;
  onNavigateToStep: (step: CoachTourStep) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function CoachTourOverlay({
  isOpen,
  stepIndex,
  onStepChange,
  onFinish,
  onSkip,
  onNavigateToStep,
  isDarkMode,
  theme,
  ui
}: CoachTourOverlayProps) {
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 390,
    h: typeof window !== 'undefined' ? window.innerHeight : 844
  }));
  const [cardHeight, setCardHeight] = useState(210);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const onNavigateRef = useRef(onNavigateToStep);
  onNavigateRef.current = onNavigateToStep;

  const clampedIdx = Math.max(0, Math.min(stepIndex, COACH_TOUR_STEPS.length - 1));
  const current = COACH_TOUR_STEPS[clampedIdx];
  const isFirst = clampedIdx === 0;
  const isLast = clampedIdx === COACH_TOUR_STEPS.length - 1;

  // Navigate the app whenever the active tour step changes
  useEffect(() => {
    if (!isOpen) return;
    onNavigateRef.current(current);
  }, [isOpen, current]);

  // Measure target element & keep spotlight locked on scroll / resize
  useEffect(() => {
    if (!isOpen) {
      setTargetRect(null);
      return;
    }

    let cancelled = false;
    let observer: ResizeObserver | null = null;
    let rafId: number | null = null;
    let scrolledOnce = false;

    const measure = (allowScroll = false) => {
      if (cancelled) return;
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      const el = findVisibleTarget(current.target);
      if (!el) {
        setTargetRect(null);
        return;
      }

      if (allowScroll && !scrolledOnce) {
        scrolledOnce = true;
        const prefersReduced =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const r = el.getBoundingClientRect();
        const outOfView = r.top < 84 || r.bottom > window.innerHeight - 180;
        if (outOfView) {
          el.scrollIntoView({
            behavior: prefersReduced ? 'auto' : 'smooth',
            block: 'center',
            inline: 'nearest'
          });
        }
      }

      const rect = el.getBoundingClientRect();
      if (rect.width > 4 && rect.height > 4) {
        setTargetRect({
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height
        });
      }

      if (typeof ResizeObserver !== 'undefined' && !observer) {
        observer = new ResizeObserver(() => {
          measure(false);
        });
        observer.observe(el);
      }
    };

    const scheduleMeasure = (allowScroll = false) => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => measure(allowScroll));
    };

    // Wait for tab render + scroll settle
    const t1 = window.setTimeout(() => scheduleMeasure(true), 40);
    const t2 = window.setTimeout(() => scheduleMeasure(false), 260);
    const t3 = window.setTimeout(() => scheduleMeasure(false), 520);

    const handleScrollOrResize = () => scheduleMeasure(false);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (observer) observer.disconnect();
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, current]);

  // Track rendered tooltip card height so above/below placement is always accurate
  useLayoutEffect(() => {
    if (!isOpen || !cardRef.current) return;
    const h = cardRef.current.getBoundingClientRect().height;
    if (h > 0 && Math.abs(h - cardHeight) > 2) {
      setCardHeight(h);
    }
  }, [isOpen, clampedIdx, targetRect, viewport.w, cardHeight]);

  // Keyboard navigation (Escape, ArrowLeft, ArrowRight)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isLast) onFinish();
        else onStepChange(clampedIdx + 1);
      } else if (e.key === 'ArrowLeft' && !isFirst) {
        e.preventDefault();
        onStepChange(clampedIdx - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isFirst, isLast, clampedIdx, onStepChange, onFinish, onSkip]);

  if (!isOpen) return null;

  const { cardSurface, subtleText, borderLineClass, btnProps } = ui;
  const pad = 6;
  const safeMargin = 12;
  const cardWidth = Math.min(360, viewport.w - safeMargin * 2);

  // Compute clamped spotlight box within viewport bounds
  const spot = targetRect
    ? (() => {
        const left = Math.max(4, targetRect.left - pad);
        const top = Math.max(4, targetRect.top - pad);
        const right = Math.min(viewport.w - 4, targetRect.left + targetRect.width + pad);
        const bottom = Math.min(viewport.h - 4, targetRect.top + targetRect.height + pad);
        return {
          left,
          top,
          width: Math.max(24, right - left),
          height: Math.max(24, bottom - top)
        };
      })()
    : null;

  // Compute tooltip card position anchored to spotlight (or docked cleanly near bottom)
  let cardTop = Math.max(safeMargin, viewport.h - cardHeight - 24);
  let cardLeft = Math.round((viewport.w - cardWidth) / 2);
  let arrowSide: 'top' | 'bottom' | 'none' = 'none';
  let arrowOffsetX = cardWidth / 2;

  if (spot) {
    const gap = 14;
    const spaceBelow = viewport.h - (spot.top + spot.height) - safeMargin;
    const spaceAbove = spot.top - safeMargin;
    const targetCenterX = spot.left + spot.width / 2;

    cardLeft = Math.max(
      safeMargin,
      Math.min(viewport.w - cardWidth - safeMargin, Math.round(targetCenterX - cardWidth / 2))
    );
    arrowOffsetX = Math.max(24, Math.min(cardWidth - 24, targetCenterX - cardLeft));

    if (spaceBelow >= cardHeight + gap) {
      cardTop = Math.round(spot.top + spot.height + gap);
      arrowSide = 'top';
    } else if (spaceAbove >= cardHeight + gap) {
      cardTop = Math.round(spot.top - cardHeight - gap);
      arrowSide = 'bottom';
    } else {
      // Target takes most of the screen height — anchor cleanly near bottom edge
      cardTop = Math.max(safeMargin, Math.round(viewport.h - cardHeight - 16));
      arrowSide = 'none';
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="coach-tour-title"
    >
      {/* SVG Spotlight Mask Backdrop */}
      <svg
        className="fixed inset-0 w-full h-full pointer-events-auto"
        onClick={onSkip}
        aria-hidden="true"
      >
        <defs>
          <mask id="coach-tour-spotlight-mask">
            <rect width="100%" height="100%" fill="white" />
            {spot && (
              <rect
                x={spot.left}
                y={spot.top}
                width={spot.width}
                height={spot.height}
                rx={16}
                ry={16}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill="rgba(7, 13, 23, 0.72)"
          mask="url(#coach-tour-spotlight-mask)"
        />
      </svg>

      {/* Crisp Spotlight Ring Around Target Element */}
      {spot && (
        <div
          aria-hidden="true"
          className="fixed pointer-events-none rounded-2xl transition-all duration-200 ease-out"
          style={{
            top: spot.top,
            left: spot.left,
            width: spot.width,
            height: spot.height,
            boxShadow: `0 0 0 2.5px ${theme.accent400}, 0 0 0 6px ${theme.accent400}33`
          }}
        />
      )}

      {/* Anchored Tooltip Card */}
      <div
        ref={cardRef}
        onClick={(e) => e.stopPropagation()}
        className={`fixed rounded-2xl border shadow-2xl p-4 sm:p-5 transition-all duration-200 ease-out ${cardSurface}`}
        style={{
          top: cardTop,
          left: cardLeft,
          width: cardWidth
        }}
      >
        {/* Directional Pointer Arrow */}
        {arrowSide !== 'none' && (
          <div
            aria-hidden="true"
            className={`absolute w-3 h-3 rotate-45 border ${
              isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'
            } ${
              arrowSide === 'top'
                ? '-top-[7px] border-r-0 border-b-0'
                : '-bottom-[7px] border-l-0 border-t-0'
            }`}
            style={{ left: arrowOffsetX - 6 }}
          />
        )}

        {/* Top Progress Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="text-[11px] font-extrabold uppercase tracking-[0.1em] tabular-nums"
              style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
            >
              Step {clampedIdx + 1} of {COACH_TOUR_STEPS.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Skip interactive tour"
            className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-1 -mr-1.5 rounded-lg transition ${
              isDarkMode
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <span>Skip</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Segmented Progress Bar */}
        <div className="mt-2.5 flex items-center gap-1" aria-hidden="true">
          {COACH_TOUR_STEPS.map((s, idx) => (
            <div
              key={s.id}
              className={`h-1 flex-1 rounded-full transition-colors ${
                idx <= clampedIdx
                  ? ''
                  : isDarkMode
                    ? 'bg-slate-800'
                    : 'bg-slate-200'
              }`}
              style={
                idx <= clampedIdx
                  ? { backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }
                  : undefined
              }
            />
          ))}
        </div>

        {/* Step Title & Plain-English Explanation */}
        <div className="mt-3.5 space-y-1.5">
          <h3 id="coach-tour-title" className="text-[15px] font-extrabold tracking-tight leading-snug">
            {current.title}
          </h3>
          <p className={`text-xs font-medium leading-relaxed ${subtleText}`}>{current.body}</p>
        </div>

        {/* Footer Controls */}
        <div className={`mt-4 pt-3 border-t flex items-center justify-between gap-2 ${borderLineClass}`}>
          <button
            type="button"
            disabled={isFirst}
            onClick={() => onStepChange(clampedIdx - 1)}
            {...btnProps('secondary', 'sm', 'disabled:opacity-40')}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isLast) onFinish();
              else onStepChange(clampedIdx + 1);
            }}
            {...btnProps('primary', 'sm')}
          >
            <span>{isLast ? 'Finish Tour' : 'Next'}</span>
            {!isLast && <ChevronRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
