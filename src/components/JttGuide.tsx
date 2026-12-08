import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AppTheme, Team, UiStyles } from '../types';
import { computeScorecardTotals, getTeamCoverageMetrics } from '../utils/teamHelpers';
import { useDialogFocus } from '../utils/uiHelpers';
import { Check, ChevronDown, ChevronRight, HelpCircle, Sparkles, X } from './Icons';

export const WEEKLY_GUIDE_DISMISSED_KEY = 'jtt_weekly_guide_dismissed_v1';

export const readWeeklyGuideDismissed = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(WEEKLY_GUIDE_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
};

export const writeWeeklyGuideDismissed = (dismissed: boolean): void => {
  if (typeof window === 'undefined') return;
  try {
    if (dismissed) {
      window.localStorage.setItem(WEEKLY_GUIDE_DISMISSED_KEY, '1');
    } else {
      window.localStorage.removeItem(WEEKLY_GUIDE_DISMISSED_KEY);
    }
  } catch {
    // Ignore storage write errors in restricted browsing contexts
  }
};

interface WeeklyStepItem {
  num: string;
  title: string;
  hint: string;
  done: boolean;
  onClick: () => void;
}

interface WeeklyChecklistCallbacks {
  onGoDetailsOrRsvp: (mode: 'details' | 'messages') => void;
  onGoLineup: () => void;
  onGoShareOrScore: (subTab: 'messages' | 'scorecard') => void;
  onGoLogOrReset: () => void;
}

function buildWeeklyChecklistSteps(
  activeTeam: Team,
  isTeamLogged: boolean,
  callbacks: WeeklyChecklistCallbacks
): {
  steps: WeeklyStepItem[];
  completedCount: number;
  firstIncompleteIdx: number;
} {
  const cov = getTeamCoverageMetrics(activeTeam);
  const scores = computeScorecardTotals(activeTeam);
  const m = activeTeam.matchInfo;
  const hasDetails = Boolean(m.date.trim() && m.opponent.trim() && m.location.trim());
  const isAway = (m.homeAway || 'Home') === 'Away';

  const step1Done = hasDetails && activeTeam.players.length > 0 && cov.pendingCount === 0;
  const step2Done = cov.totalMatches > 0 && cov.filledMatches === cov.totalMatches;
  const step3Done = step2Done && (isAway || scores.hasAnyScore);
  const step4Done = isTeamLogged;

  const steps: WeeklyStepItem[] = [
    {
      num: '01',
      title: 'Details & RSVP',
      hint: !hasDetails
        ? 'Add date, opponent & site'
        : cov.pendingCount > 0
          ? `${cov.pendingCount} pending — send RSVP link`
          : `${cov.inCount} IN · Roll call complete`,
      done: step1Done,
      onClick: () => callbacks.onGoDetailsOrRsvp(hasDetails ? 'messages' : 'details')
    },
    {
      num: '02',
      title: 'Build Lineup',
      hint: step2Done
        ? cov.isSplitHourPlayable
          ? 'Split hour filled for 3 players'
          : 'All courts filled'
        : 'Use Auto-Fill or tap slots',
      done: step2Done,
      onClick: callbacks.onGoLineup
    },
    {
      num: '03',
      title: isAway ? 'Send Lineup' : 'Send & Score',
      hint: isAway
        ? 'Text parents & opposing coach'
        : scores.hasAnyScore
          ? `Score ${scores.ourGames}–${scores.oppGames} recorded`
          : 'Send lineup & enter Home scores',
      done: step3Done,
      onClick: () => callbacks.onGoShareOrScore(isAway || !step2Done ? 'messages' : 'scorecard')
    },
    {
      num: '04',
      title: 'Reset',
      hint: step4Done
        ? (activeTeam.schedule?.length || 0) > 0
          ? 'Logged · Ready to load next match'
          : 'Logged · Ready to reset for next week'
        : (activeTeam.schedule?.length || 0) > 0
          ? 'Log, reset & load next match in 1 step'
          : 'Log to History & reset in 1 step',
      done: step4Done,
      onClick: callbacks.onGoLogOrReset
    }
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const firstIncompleteIdx = steps.findIndex((s) => !s.done);
  return { steps, completedCount, firstIncompleteIdx };
}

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
        className={`w-6 h-6 -my-1 rounded-full inline-flex items-center justify-center transition focus-visible:outline-2 focus-visible:outline-offset-2 ${
          open
            ? isDarkMode
              ? 'bg-slate-700 text-white'
              : 'bg-slate-200 text-slate-900'
            : isDarkMode
              ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
        }`}
      >
        <HelpCircle className="w-3.5 h-3.5" />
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
                className={`w-6 h-6 -mt-1 -mr-1 rounded-full inline-flex items-center justify-center shrink-0 transition ${
                  isDarkMode
                    ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                    : 'text-slate-400 hover:text-slate-800 hover:bg-slate-100'
                }`}
              >
                <X className="w-3.5 h-3.5" />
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
                className="mt-2.5 text-xs font-extrabold inline-flex items-center gap-1 hover:underline"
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

interface WeeklyCoachChecklistProps extends WeeklyChecklistCallbacks {
  activeTeam: Team;
  isTeamLogged: boolean;
  onOpenGuide: () => void;
  onStartTour?: () => void;
  onDismiss: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
  variant?: 'mobile' | 'desktop';
}

export function WeeklyCoachChecklist({
  activeTeam,
  isTeamLogged,
  onGoDetailsOrRsvp,
  onGoLineup,
  onGoShareOrScore,
  onGoLogOrReset,
  onOpenGuide,
  onStartTour,
  onDismiss,
  isDarkMode,
  theme,
  ui,
  variant = 'mobile'
}: WeeklyCoachChecklistProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const { cardSurface, subtleText, borderLineClass, btnProps } = ui;

  const { steps, completedCount, firstIncompleteIdx } = buildWeeklyChecklistSteps(
    activeTeam,
    isTeamLogged,
    {
      onGoDetailsOrRsvp,
      onGoLineup,
      onGoShareOrScore,
      onGoLogOrReset
    }
  );

  const nextStep = firstIncompleteIdx >= 0 ? steps[firstIncompleteIdx] : null;
  const allDone = completedCount === steps.length;

  return (
    <section
      aria-label="Weekly JTT Checklist"
      className={`${
        variant === 'mobile' ? 'rounded-2xl shadow-xs' : 'rounded-2xl shadow-2xs'
      } border overflow-hidden transition-colors ${cardSurface}`}
    >
      {/* COMPACT COLLAPSIBLE BAR HEADER */}
      <div className="px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-2 min-h-[52px]">
        <button
          type="button"
          onClick={() => setIsExpanded((v) => !v)}
          aria-expanded={isExpanded}
          className="flex-1 min-w-0 flex items-center gap-2.5 text-left py-0.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 group"
        >
          {/* Compact Step Counter Ring */}
          <span
            aria-hidden="true"
            className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-extrabold tabular-nums shrink-0 ${
              allDone
                ? isDarkMode
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-emerald-100 text-emerald-700'
                : ''
            }`}
            style={
              !allDone
                ? {
                    backgroundColor: isDarkMode ? 'rgba(163, 230, 53, 0.14)' : `${theme.dark900}12`,
                    color: isDarkMode ? theme.accent400 : theme.dark900
                  }
                : undefined
            }
          >
            {allDone ? <Check className="w-3.5 h-3.5" /> : `${completedCount}/4`}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs sm:text-[13px] font-extrabold tracking-tight whitespace-nowrap">
                Weekly Checklist
              </span>
              {variant === 'desktop' && nextStep && (
                <>
                  <span aria-hidden="true" className={subtleText}>
                    ·
                  </span>
                  <span className={`text-xs font-medium truncate ${subtleText}`}>
                    Next: {nextStep.title} — {nextStep.hint}
                  </span>
                </>
              )}
            </div>
            {variant === 'mobile' && (
              <div className={`text-[11px] font-medium truncate leading-tight mt-0.5 ${subtleText}`}>
                {nextStep ? `Next: ${nextStep.title}` : 'All 4 steps complete · Ready to Reset'}
              </div>
            )}
          </div>

          <ChevronDown
            className={`w-4 h-4 shrink-0 transition-transform duration-150 ${subtleText} ${
              isExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        {/* Right Controls: 1-Tap Interactive Tour + Dismiss */}
        <div className="flex items-center gap-1 shrink-0">
          {onStartTour && (
            <button
              type="button"
              onClick={onStartTour}
              {...btnProps('primary', 'sm', 'whitespace-nowrap shrink-0')}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Tour</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Hide weekly checklist bar"
            title="Hide from Home (always available via ? Help button)"
            className={`w-8 h-8 rounded-full inline-flex items-center justify-center transition shrink-0 ${
              isDarkMode
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-400 hover:text-slate-800 hover:bg-slate-100'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* EXPANDED 4-STEP CHECKLIST */}
      {isExpanded && (
        <div className={`border-t ${borderLineClass}`}>
          <div
            className={
              variant === 'desktop'
                ? `grid grid-cols-4 divide-x ${
                    isDarkMode ? 'divide-slate-800' : 'divide-slate-100'
                  }`
                : `px-3.5 sm:px-4 py-1.5 divide-y ${
                    isDarkMode ? 'divide-slate-800' : 'divide-slate-100'
                  }`
            }
          >
            {steps.map((step, idx) => {
              const isNext = idx === firstIncompleteIdx;
              return (
                <button
                  key={step.num}
                  type="button"
                  onClick={step.onClick}
                  className={
                    variant === 'desktop'
                      ? `px-4 py-3 flex items-start gap-2.5 text-left transition group ${
                          isDarkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/90'
                        }`
                      : `w-full py-2.5 flex items-center gap-3 text-left transition group ${
                          isDarkMode ? 'hover:opacity-90' : 'hover:opacity-85'
                        }`
                  }
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 transition ${
                      step.done
                        ? isDarkMode
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-emerald-100 text-emerald-700'
                        : isNext
                          ? ''
                          : isDarkMode
                            ? 'bg-slate-800 text-slate-400'
                            : 'bg-slate-100 text-slate-500'
                    }`}
                    style={
                      !step.done && isNext
                        ? { backgroundColor: theme.accent400, color: theme.accentText }
                        : undefined
                    }
                  >
                    {step.done ? <Check className="w-3.5 h-3.5" /> : step.num}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-xs font-extrabold leading-tight truncate ${
                        step.done ? `line-through ${subtleText}` : ''
                      }`}
                    >
                      {step.title}
                    </div>
                    <div className={`text-[11px] font-medium truncate mt-0.5 ${subtleText}`}>
                      {step.hint}
                    </div>
                  </div>

                  <ChevronRight
                    className={`w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${subtleText} ${
                      variant === 'desktop' ? 'mt-0.5' : ''
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div
            className={`px-3.5 sm:px-4 py-2 border-t flex items-center justify-between gap-2 text-[11px] ${borderLineClass} ${
              isDarkMode ? 'bg-slate-900/40' : 'bg-slate-50/70'
            }`}
          >
            <span className={`font-medium ${subtleText}`}>
              New to JTT? Tap any step above to jump right in.
            </span>
            <button
              type="button"
              onClick={onOpenGuide}
              className="font-extrabold inline-flex items-center gap-0.5 hover:underline whitespace-nowrap shrink-0"
              style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
            >
              <span>JTT Terms</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

interface JttGuideModalProps extends WeeklyChecklistCallbacks {
  isOpen: boolean;
  onClose: () => void;
  activeTeam: Team;
  isTeamLogged: boolean;
  onStartTour?: () => void;
  isChecklistDismissed: boolean;
  onToggleChecklistVisibility: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

const JTT_TERMS = [
  {
    term: '1st Hr & 2nd Hr',
    detail:
      'Standard JTT plays Doubles #1 & #2 in the 1st hour and Singles #1 & #2 in the 2nd hour. A player can play once per hour—never two courts in the same hour.'
  },
  {
    term: 'Split Hour (3 Players)',
    detail:
      'Only 3 kids available? Move one Doubles court to the 2nd hour and one Singles court to the 1st hour (Auto-Fill does this automatically) so all 3 kids play both hours without defaulting.'
  },
  {
    term: 'Defaulted Court',
    detail:
      'Short on players? Open any court’s ••• menu and choose Mark Defaulted. It clears the slot, fixes your coverage count, and prints cleanly as Default in Coach Text.'
  },
  {
    term: 'Home vs. Away Scoring',
    detail:
      'In JTT, the Home captain records and submits the official scorecard. Switching a match to Away hides the scorecard while still letting you log W/L/T and player participation.'
  },
  {
    term: 'Parent Text vs. Coach Text',
    detail:
      'Parent Text includes arrival/check-in time, site, and subs for families. Coach Text is a streamlined court-by-court lineup made to send to the opposing captain.'
  },
  {
    term: 'JTT Lineup vs. Matchplay',
    detail:
      'JTT Lineup runs official weekly team matches. Matchplay (in the top switcher) is a separate round-robin tool for casual practices and ladder play.'
  }
];

export function JttGuideModal(props: JttGuideModalProps) {
  if (!props.isOpen) return null;
  return <JttGuideModalDialog {...props} />;
}

function JttGuideModalDialog({
  onClose,
  activeTeam,
  isTeamLogged,
  onGoDetailsOrRsvp,
  onGoLineup,
  onGoShareOrScore,
  onGoLogOrReset,
  onStartTour,
  isChecklistDismissed,
  onToggleChecklistVisibility,
  isDarkMode,
  theme,
  ui
}: JttGuideModalProps) {
  const dialogRef = useDialogFocus(onClose);
  const { cardSurface, mutedSurface, subtleText, borderLineClass, btnProps } = ui;

  const { steps, completedCount, firstIncompleteIdx } = buildWeeklyChecklistSteps(
    activeTeam,
    isTeamLogged,
    {
      onGoDetailsOrRsvp: (mode) => {
        onClose();
        onGoDetailsOrRsvp(mode);
      },
      onGoLineup: () => {
        onClose();
        onGoLineup();
      },
      onGoShareOrScore: (subTab) => {
        onClose();
        onGoShareOrScore(subTab);
      },
      onGoLogOrReset: () => {
        onClose();
        onGoLogOrReset();
      }
    }
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3.5 sm:p-5"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="jtt-guide-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg max-h-[calc(100dvh-2rem)] rounded-2xl border shadow-2xl flex flex-col overflow-hidden outline-none ${cardSurface}`}
      >
        <div className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${borderLineClass}`}>
          <div>
            <h2 id="jtt-guide-title" className="text-base font-extrabold tracking-tight">
              JTT Coach Guide &amp; Checklist
            </h2>
            <p className={`text-xs mt-0.5 ${subtleText}`}>
              {activeTeam.name} · {completedCount} of 4 weekly steps complete
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close JTT Coach Guide"
            className={`w-9 h-9 rounded-full border inline-flex items-center justify-center shrink-0 transition ${
              isDarkMode
                ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-100'
                : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {/* Interactive Tour Launch Banner */}
          {onStartTour && (
            <div className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${mutedSurface}`}>
              <div className="min-w-0">
                <div className="text-xs font-extrabold tracking-tight">Interactive Coach Tour</div>
                <p className={`text-[11px] font-medium mt-0.5 leading-snug ${subtleText}`}>
                  Step through each screen with live tooltips in 30 seconds.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartTour();
                }}
                {...btnProps('primary', 'sm', 'shrink-0 whitespace-nowrap')}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Start Tour</span>
              </button>
            </div>
          )}

          {/* Live Interactive 4-Step Weekly Checklist */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className={`text-xs font-extrabold uppercase tracking-[0.12em] ${subtleText}`}>
                Weekly Match Checklist
              </h3>
              <span className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                {completedCount} of 4
              </span>
            </div>
            <div className={`divide-y ${isDarkMode ? 'divide-slate-800' : 'divide-slate-100'}`}>
              {steps.map((step, idx) => {
                const isNext = idx === firstIncompleteIdx;
                return (
                  <button
                    key={step.num}
                    type="button"
                    onClick={step.onClick}
                    className={`w-full py-2.5 first:pt-1 last:pb-1 flex items-center gap-3 text-left transition group ${
                      isDarkMode ? 'hover:opacity-90' : 'hover:opacity-85'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 transition ${
                        step.done
                          ? isDarkMode
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-emerald-100 text-emerald-700'
                          : isNext
                            ? ''
                            : isDarkMode
                              ? 'bg-slate-800 text-slate-400'
                              : 'bg-slate-100 text-slate-500'
                      }`}
                      style={
                        !step.done && isNext
                          ? { backgroundColor: theme.accent400, color: theme.accentText }
                          : undefined
                      }
                    >
                      {step.done ? <Check className="w-3.5 h-3.5" /> : step.num}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-sm font-extrabold leading-tight truncate ${
                          step.done ? `line-through ${subtleText}` : ''
                        }`}
                      >
                        {step.title}
                      </div>
                      <div className={`text-xs font-medium truncate mt-0.5 ${subtleText}`}>
                        {step.hint}
                      </div>
                    </div>

                    <ChevronRight
                      className={`w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${subtleText}`}
                    />
                  </button>
                );
              })}
            </div>
          </section>

          {/* Plain-English JTT Terms */}
          <section className={`pt-5 border-t space-y-3 ${borderLineClass}`}>
            <h3 className={`text-xs font-extrabold uppercase tracking-[0.12em] ${subtleText}`}>
              JTT Terms Explained
            </h3>
            <dl className={`divide-y ${isDarkMode ? 'divide-slate-800' : 'divide-slate-100'}`}>
              {JTT_TERMS.map((item) => (
                <div key={item.term} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <dt className="text-sm font-extrabold tracking-tight">{item.term}</dt>
                  <dd className={`text-xs leading-relaxed ${subtleText}`}>{item.detail}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        <div
          className={`px-5 py-3.5 border-t flex items-center justify-between gap-3 shrink-0 ${borderLineClass}`}
        >
          <button
            type="button"
            onClick={onToggleChecklistVisibility}
            className={`text-xs font-bold hover:underline text-left ${subtleText}`}
          >
            {isChecklistDismissed
              ? 'Show checklist bar on Home'
              : 'Hide checklist bar on Home'}
          </button>
          <button type="button" onClick={onClose} {...btnProps('primary', 'sm', 'shrink-0')}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
