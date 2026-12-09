import type { AppTheme, Team, UiStyles } from '../types';
import { computeScorecardTotals, getTeamCoverageMetrics } from '../utils/teamHelpers';
import { useDialogFocus } from '../utils/uiHelpers';
import { Check, ChevronRight, X } from './Icons';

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

interface JttGuideModalProps extends WeeklyChecklistCallbacks {
  onClose: () => void;
  activeTeam: Team;
  isTeamLogged: boolean;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

const JTT_TERMS = [
  {
    term: '1st Hr & 2nd Hr',
    detail:
      'Doubles #1 & #2 play in Hour 1; Singles #1 & #2 play in Hour 2. Each player plays at most once per hour.'
  },
  {
    term: 'Split Hour (3 Players)',
    detail:
      'With 3 players IN, Auto-Fill moves 1 Doubles and 1 Singles to split hours so everyone plays twice without defaulting.'
  },
  {
    term: 'Defaulted Court',
    detail:
      'Short on players? Tap ••• on any court and choose Mark Defaulted to clear it and print Default in Coach Text.'
  },
  {
    term: 'Home vs. Away Scoring',
    detail:
      'Home captains submit the official scorecard. Away matches hide score entry but still log W/L/T and participation.'
  },
  {
    term: 'Parent Text vs. Coach Text',
    detail:
      'Parent Text includes arrival time, site, and subs. Coach Text is a clean court-by-court lineup for the opposing captain.'
  },
  {
    term: 'Matchplay / Subs',
    detail:
      'Extra players marked IN who aren’t on a court appear automatically as subs in your lineup and parent messages.'
  }
];

export function JttGuideModal({
  onClose,
  activeTeam,
  isTeamLogged,
  onGoDetailsOrRsvp,
  onGoLineup,
  onGoShareOrScore,
  onGoLogOrReset,
  isDarkMode,
  theme,
  ui
}: JttGuideModalProps) {
  const dialogRef = useDialogFocus(onClose);
  const { cardSurface, subtleText, borderLineClass, btnProps } = ui;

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
            className={`w-11 h-11 sm:w-9 sm:h-9 rounded-full border inline-flex items-center justify-center shrink-0 transition ${
              isDarkMode
                ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-100'
                : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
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
                    className={`w-full min-h-[52px] py-2.5 first:pt-1 last:pb-1 flex items-center gap-3 text-left transition group ${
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
          className={`px-5 py-3.5 border-t flex items-center justify-end gap-3 shrink-0 ${borderLineClass}`}
        >
          <button type="button" onClick={onClose} {...btnProps('primary', 'sm', 'shrink-0')}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
