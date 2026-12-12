import type { AppTheme, StepId } from '../types';
import {
  LayoutGrid,
  Send,
  TennisBall,
  Users
} from './Icons';

interface MobileLandscapeRailProps {
  currentStep: StepId;
  navigateStep: (step: StepId) => void;
  isWorkspaceOwner?: boolean;
  isDarkMode: boolean;
  theme: AppTheme;
}

export function MobileLandscapeRail({
  currentStep,
  navigateStep,
  isWorkspaceOwner = true,
  isDarkMode,
  theme
}: MobileLandscapeRailProps) {
  const allNavItems: Array<{ id: StepId; label: string; Icon: typeof TennisBall }> = [
    { id: 0, label: 'Home', Icon: TennisBall },
    { id: 1, label: 'Check-In', Icon: Users },
    { id: 2, label: 'Lineup', Icon: LayoutGrid },
    { id: 3, label: 'Matchday', Icon: Send }
  ];
  const navItems = isWorkspaceOwner ? allNavItems : allNavItems.filter((item) => item.id !== 1);

  const railSurface = isDarkMode
    ? 'bg-[#09111E] border-slate-800/90 text-slate-100'
    : 'bg-[#F4F6FA] border-slate-200/90 text-slate-900';

  return (
    <aside
      aria-label="Mobile landscape navigation"
      className={`hidden phone-landscape:flex flex-col fixed inset-y-0 left-0 z-40 w-[calc(4rem+env(safe-area-inset-left))] pl-[env(safe-area-inset-left)] border-r select-none ${railSurface}`}
    >
      <nav
        aria-label="Main navigation"
        className="flex-1 min-h-0 flex flex-col justify-center gap-1.5 px-1.5 py-2 overflow-y-auto"
      >
        {navItems.map(({ id, label, Icon }) => {
          const active = currentStep === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigateStep(id)}
              aria-current={active ? 'page' : undefined}
              className={`w-full min-h-[44px] py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
                active
                  ? isDarkMode
                    ? 'bg-[#132238] text-white ring-1 ring-slate-700/70'
                    : 'bg-[#0B192C] text-white shadow-2xs'
                  : isDarkMode
                    ? 'text-slate-400 hover:text-white hover:bg-[#132238]/55'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-200/70'
              }`}
            >
              <Icon
                className="w-[18px] h-[18px] shrink-0"
                style={active ? { color: theme.accent400 } : undefined}
              />
              <span className={`text-[10px] leading-none truncate max-w-full ${active ? 'font-black' : 'font-semibold'}`}>
                {label}
              </span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
