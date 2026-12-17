import { memo } from 'react';
import type { AppTheme, StepId, UiStyles } from '../types';
import { Home, LayoutGrid, Send, Users } from './Icons';

interface BottomDockProps {
  currentStep: StepId;
  navigateStep: (step: StepId) => void;
  isWorkspaceOwner?: boolean;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export const BottomDock = memo(function BottomDock({
  currentStep,
  navigateStep,
  isWorkspaceOwner = true,
  isDarkMode,
  theme,
  ui
}: BottomDockProps) {
  const { subtleText } = ui;

  const allNavItems: Array<{ id: StepId; label: string; Icon: typeof Home }> = [
    { id: 0, label: 'Home', Icon: Home },
    { id: 1, label: 'Check-In', Icon: Users },
    { id: 2, label: 'Lineup', Icon: LayoutGrid },
    { id: 3, label: 'Matchday', Icon: Send }
  ];
  const navItems = isWorkspaceOwner ? allNavItems : allNavItems.filter((item) => item.id !== 1);

  return (
    <nav
      aria-label="Bottom navigation"
      className="lg:hidden phone-landscape:hidden [@media(max-width:559px)_and_(max-height:480px)]:hidden fixed bottom-0 inset-x-0 z-40 pointer-events-none px-3.5 md:px-6 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1"
    >
      <div className="relative z-10 max-w-md md:max-w-xl mx-auto">
        <div
          className={`pointer-events-auto w-full p-1 rounded-full border shadow-[0_12px_32px_-8px_rgba(11,25,44,0.22)] backdrop-blur-xl grid ${
            navItems.length === 3 ? 'grid-cols-3' : 'grid-cols-4'
          } gap-1 ${
            isDarkMode
              ? 'bg-surface-dark/92 border-slate-700/70'
              : 'bg-white/94 border-slate-200/90'
          }`}
        >
          {navItems.map(({ id, label, Icon }) => {
            const active = currentStep === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigateStep(id)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[44px] px-1.5 sm:px-2 py-1 rounded-full flex flex-col items-center justify-center gap-0.5 transition active:scale-[0.97] ${
                  active
                    ? 'shadow-sm'
                    : isDarkMode
                      ? 'hover:bg-white/5'
                      : 'hover:bg-slate-100/80'
                }`}
                style={
                  active
                    ? isDarkMode
                      ? { backgroundColor: theme.accent400, color: theme.accentText }
                      : { backgroundColor: theme.dark900, color: '#FFFFFF' }
                    : undefined
                }
              >
                <Icon
                  className="w-[18px] h-[18px] shrink-0"
                  style={
                    active
                      ? isDarkMode
                        ? { color: theme.accentText }
                        : { color: theme.accent400 }
                      : { color: isDarkMode ? '#94A3B8' : '#475569' }
                  }
                />
                <span
                  className={`text-xs leading-none whitespace-nowrap ${
                    active ? 'font-extrabold' : `font-semibold ${subtleText}`
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
});
