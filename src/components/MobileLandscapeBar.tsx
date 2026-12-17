import React from 'react';
import type { AppTheme, SettingsTab, StepId, Team } from '../types';
import { Bell, Settings, TennisBall, X } from './Icons';
import { TeamSwitcherBar } from './TeamSwitcherBar';

export interface MobileLandscapeBarProps {
  teams: Team[];
  activeTeam: Team;
  currentStep: StepId;
  isPracticeMode: boolean;
  canManageAdmin: boolean;
  isMatchDayPreview: boolean;
  effectiveLoggedTeamIds: Set<string>;
  hasUnreadNotificationDot: boolean;
  totalNotificationCount: number;
  selectTeam: (teamId: string) => void;
  togglePracticeMode: (enable: boolean) => void;
  exitMatchDayMode: () => void;
  openNotificationsModal: () => void;
  openSettingsModal: (tab?: SettingsTab) => void;
  isDarkMode: boolean;
  theme: AppTheme;
}

export const MobileLandscapeBar = React.memo(function MobileLandscapeBar({
  teams,
  activeTeam,
  currentStep,
  isPracticeMode,
  canManageAdmin,
  isMatchDayPreview,
  effectiveLoggedTeamIds,
  hasUnreadNotificationDot,
  totalNotificationCount,
  selectTeam,
  togglePracticeMode,
  exitMatchDayMode,
  openNotificationsModal,
  openSettingsModal,
  isDarkMode,
  theme
}: MobileLandscapeBarProps) {
  return (
    <div className="hidden phone-landscape:flex items-center justify-between gap-2 mb-2 min-h-[34px] shrink-0">
      <div className="flex-1 min-w-0 flex items-center gap-2">
        {!isPracticeMode && currentStep !== 0 && teams.length > 1 ? (
          <TeamSwitcherBar
            teams={teams}
            activeTeamId={activeTeam.id}
            selectTeam={selectTeam}
            sessionLoggedTeamIds={effectiveLoggedTeamIds}
            isDarkMode={isDarkMode}
            theme={theme}
          />
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
              style={{ backgroundColor: theme.dark900, color: theme.accent400 }}
            >
              <TennisBall className="w-3.5 h-3.5" />
            </span>
            {isPracticeMode && (
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isDarkMode ? 'bg-teal-400' : 'bg-teal-600'
                }`}
              />
            )}
            <span
              className={`text-xs font-extrabold tracking-tight truncate ${
                isDarkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              {isPracticeMode ? 'Matchplay' : activeTeam.name}
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {canManageAdmin && (
          <div
            role="group"
            aria-label="Workspace mode"
            className={`inline-flex items-center p-0.5 rounded-full border ${
              isDarkMode ? 'bg-surface-dark border-slate-800' : 'bg-white border-slate-200/90'
            }`}
          >
            <button
              type="button"
              aria-pressed={!isPracticeMode}
              onClick={() => {
                if (isPracticeMode) togglePracticeMode(false);
              }}
              className={`h-7 px-2.5 rounded-full text-xs font-extrabold transition ${
                !isPracticeMode
                  ? isDarkMode
                    ? 'bg-slate-700 text-white'
                    : 'bg-slate-900 text-white'
                  : isDarkMode
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              JTT
            </button>
            <button
              type="button"
              aria-pressed={isPracticeMode}
              onClick={() => {
                if (!isPracticeMode) togglePracticeMode(true);
              }}
              className={`h-7 px-2.5 rounded-full text-xs font-extrabold transition ${
                isPracticeMode
                  ? isDarkMode
                    ? 'bg-teal-500/25 text-teal-200'
                    : 'bg-teal-600 text-white'
                  : isDarkMode
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Matchplay
            </button>
          </div>
        )}
        {isMatchDayPreview && (
          <button
            type="button"
            onClick={exitMatchDayMode}
            aria-label="Match-Day Mode preview is active. Tap to return to Head Coach view."
            className={`h-9 px-2.5 rounded-full border text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap transition active:scale-95 ${
              isDarkMode
                ? 'bg-brand-lime/15 hover:bg-brand-lime/25 border-brand-lime/35 text-brand-lime'
                : 'bg-lime-100 hover:bg-lime-200/80 border-lime-300 text-brand-navy'
            }`}
          >
            <span>Match-Day</span>
            <X className="w-3 h-3 shrink-0 opacity-75" />
          </button>
        )}
        <button
          type="button"
          onClick={openNotificationsModal}
          aria-label={
            totalNotificationCount > 0
              ? `Notifications (${totalNotificationCount} active)`
              : 'Notifications'
          }
          className={`relative w-9 h-9 rounded-full border flex items-center justify-center transition active:scale-95 ${
            isDarkMode
              ? 'bg-surface-dark border-slate-800 text-slate-200 hover:bg-surface-dark-elevated'
              : 'bg-white border-slate-200/90 text-slate-700 shadow-2xs hover:bg-slate-50'
          }`}
        >
          <Bell className="w-4 h-4" />
          {hasUnreadNotificationDot && (
            <span
              aria-hidden="true"
              className="absolute top-2 right-2 w-2 h-2 rounded-full"
              style={{
                backgroundColor: isDarkMode ? theme.accent400 : '#059669'
              }}
            />
          )}
        </button>
        <button
          type="button"
          onClick={() => openSettingsModal('hub')}
          aria-label="Settings"
          className={`w-9 h-9 rounded-full border flex items-center justify-center transition active:scale-95 ${
            isDarkMode
              ? 'bg-surface-dark border-slate-800 text-slate-200 hover:bg-surface-dark-elevated'
              : 'bg-white border-slate-200/90 text-slate-700 shadow-2xs hover:bg-slate-50'
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});
