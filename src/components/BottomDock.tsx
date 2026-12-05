import type { RefObject, TouchEvent } from 'react';
import type { AppTheme, StepId, Team, UiStyles } from '../types';
import { ChevronLeft, ChevronRight, LayoutGrid, Send, TennisBall, Users } from './Icons';

interface BottomDockProps {
  teamsCount: number;
  activeTeam: Team;
  activeTeamIdx: number;
  prevTeam: Team;
  prevTeamIdx: number;
  nextTeam: Team;
  nextTeamIdx: number;
  currentStep: StepId;
  navigateStep: (step: StepId) => void;
  isSquadSheetOpen: boolean;
  setIsSquadSheetOpen: (open: boolean) => void;
  arrowBarTrackRef: RefObject<HTMLButtonElement | null>;
  arrowBarOffsetX: number;
  arrowBarAnim: boolean;
  commitArrowBarSlide: (delta: number) => void;
  handleArrowBarTouchStart: (e: TouchEvent<HTMLDivElement>) => void;
  handleArrowBarTouchMove: (e: TouchEvent<HTMLDivElement>) => void;
  handleArrowBarTouchEnd: () => void;
  handleArrowBarClickCapture: (e: React.MouseEvent<HTMLDivElement>) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function BottomDock({
  teamsCount,
  activeTeam,
  activeTeamIdx,
  prevTeam,
  prevTeamIdx,
  nextTeam,
  nextTeamIdx,
  currentStep,
  navigateStep,
  isSquadSheetOpen,
  setIsSquadSheetOpen,
  arrowBarTrackRef,
  arrowBarOffsetX,
  arrowBarAnim,
  commitArrowBarSlide,
  handleArrowBarTouchStart,
  handleArrowBarTouchMove,
  handleArrowBarTouchEnd,
  handleArrowBarClickCapture,
  isDarkMode,
  theme,
  ui
}: BottomDockProps) {
  const { subtleText, btnProps } = ui;

  const navItems: Array<{ id: StepId; label: string; Icon: typeof TennisBall }> = [
    { id: 0, label: 'Home', Icon: TennisBall },
    { id: 1, label: 'Check-In', Icon: Users },
    { id: 2, label: 'Lineup', Icon: LayoutGrid },
    { id: 3, label: 'Export', Icon: Send }
  ];

  return (
    <nav
      aria-label="Main navigation"
      className={`lg:hidden phone-landscape:hidden fixed bottom-0 inset-x-0 z-30 border-t shadow-lg pb-[max(1.25rem,env(safe-area-inset-bottom))] ${
        isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/90'
      }`}
    >
      {teamsCount > 1 && currentStep !== 0 && (
        <div
          onTouchStart={handleArrowBarTouchStart}
          onTouchMove={handleArrowBarTouchMove}
          onTouchEnd={handleArrowBarTouchEnd}
          onTouchCancel={handleArrowBarTouchEnd}
          onClickCapture={handleArrowBarClickCapture}
          className={`border-b touch-pan-y select-none ${
            isDarkMode ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200/80 bg-slate-50/90'
          }`}
        >
          <div className="max-w-lg md:max-w-2xl mx-auto px-3 py-1.5 flex items-center justify-center">
            <div className="w-full max-w-[320px] flex items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => commitArrowBarSlide(-1)}
                aria-label="Previous team"
                {...btnProps('secondary', 'icon')}
              >
                <ChevronLeft className="w-4 h-4 stroke-[2.25]" />
              </button>
              <button
                ref={arrowBarTrackRef}
                type="button"
                onClick={() => setIsSquadSheetOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={isSquadSheetOpen}
                aria-label={`Switch squad, current: ${activeTeam.name} (${activeTeamIdx + 1} of ${teamsCount})`}
                className="relative flex-1 min-w-0 h-9 rounded-xl overflow-hidden hover:opacity-85"
              >
                <div
                  className={`flex items-center w-full h-full ${
                    arrowBarAnim ? 'transition-transform duration-150 ease-out' : ''
                  }`}
                  style={{ transform: `translateX(calc(-100% + ${arrowBarOffsetX}px))` }}
                >
                  {[
                    { team: prevTeam, idx: prevTeamIdx },
                    { team: activeTeam, idx: activeTeamIdx },
                    { team: nextTeam, idx: nextTeamIdx }
                  ].map(({ team, idx }, panePos) => (
                    <div
                      key={`${panePos}-${team.id}`}
                      aria-hidden={panePos !== 1}
                      className="w-full shrink-0 px-1.5 flex items-center justify-center gap-1.5 text-center"
                    >
                      <span className="text-sm font-extrabold truncate">{team.name}</span>
                      <span className={`text-xs font-bold shrink-0 ${subtleText}`}>
                        ({idx + 1}/{teamsCount})
                      </span>
                    </div>
                  ))}
                </div>
              </button>
              <button
                type="button"
                onClick={() => commitArrowBarSlide(1)}
                aria-label="Next team"
                {...btnProps('secondary', 'icon')}
              >
                <ChevronRight className="w-4 h-4 stroke-[2.25]" />
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-lg md:max-w-2xl mx-auto px-2 py-1.5 grid grid-cols-4 gap-1">
        {navItems.map(({ id, label, Icon }) => {
          const active = currentStep === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigateStep(id)}
              aria-current={active ? 'page' : undefined}
              className="flex flex-col items-center justify-center py-1 px-1 rounded-2xl transition"
            >
              <span
                className="px-4 py-1 rounded-full transition"
                style={
                  active
                    ? isDarkMode
                      ? { backgroundColor: theme.accent400, color: theme.accentText }
                      : { backgroundColor: theme.dark900, color: theme.accent400 }
                    : { color: isDarkMode ? '#94A3B8' : '#64748B' }
                }
              >
                <Icon className="w-5 h-5" />
              </span>
              <span className={`text-xs mt-0.5 ${active ? 'font-extrabold' : `font-semibold ${subtleText}`}`}>
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
