import { useState } from 'react';
import type { AppState, AppTheme, Team, UiStyles } from '../../types';

export interface SettingsTeamsSectionProps {
  appState: AppState;
  activeTeam: Team;
  updateActiveTeam: (updater: (t: Team) => Team) => void;
  selectTeam: (teamId: string) => void;
  newTeamName: string;
  setNewTeamName: (name: string) => void;
  createTeam: () => void;
  deleteTeam: (teamId: string) => void;
  isWorkspaceOwner: boolean;
  isViewOnlyMode: boolean;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
  groupCardBg: string;
  groupDivide: string;
  rowMetaTone: string;
}

export function SettingsTeamsSection({
  appState,
  activeTeam,
  updateActiveTeam,
  selectTeam,
  newTeamName,
  setNewTeamName,
  createTeam,
  deleteTeam,
  isWorkspaceOwner,
  isViewOnlyMode,
  showToast,
  isDarkMode,
  theme,
  ui,
  groupCardBg,
  groupDivide,
  rowMetaTone
}: SettingsTeamsSectionProps) {
  const { inputSurface, btnProps } = ui;
  const [pendingDeleteTeamId, setPendingDeleteTeamId] = useState<string | null>(null);

  return (
    <div className="p-4 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3.5">
      <div className={`rounded-2xl p-4 space-y-2 ${groupCardBg}`}>
        <label htmlFor="active-team-name-input" className="block text-sm font-extrabold">
          Active Team Name
        </label>
        <input
          id="active-team-name-input"
          type="text"
          readOnly={isViewOnlyMode}
          value={activeTeam.name}
          onChange={(e) => {
            if (isViewOnlyMode) return showToast('View-Only Mode is active');
            updateActiveTeam((t) => ({ ...t, name: e.target.value }));
          }}
          className={`w-full px-3 py-2.5 rounded-xl border text-base sm:text-sm font-bold ${inputSurface}`}
        />
      </div>

      <div className="space-y-2">
        <div className={`px-1 text-xs font-bold uppercase tracking-wider tabular-nums ${rowMetaTone}`}>
          Teams ({appState.teams.length})
        </div>
        <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
          {appState.teams.map((t) => {
            const isPending = pendingDeleteTeamId === t.id;
            return (
              <div key={t.id} className="px-4 py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-extrabold truncate">{t.name}</div>
                  <div className={`text-xs tabular-nums ${rowMetaTone}`}>
                    {t.players.length} {t.players.length === 1 ? 'player' : 'players'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {t.id !== activeTeam.id ? (
                    <button
                      type="button"
                      onClick={() => selectTeam(t.id)}
                      {...btnProps('secondary', 'sm')}
                    >
                      Switch
                    </button>
                  ) : (
                    <span
                      className="text-xs font-bold px-2"
                      style={{ color: isDarkMode ? theme.accent400 : '#047857' }}
                    >
                      Active
                    </span>
                  )}

                  {isWorkspaceOwner &&
                    appState.teams.length > 1 &&
                    (isPending ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteTeamId(null)}
                          {...btnProps('secondary', 'sm')}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deleteTeam(t.id);
                            setPendingDeleteTeamId(null);
                          }}
                          {...btnProps('destructive', 'sm')}
                        >
                          Delete
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (isViewOnlyMode) return showToast('View-Only Mode is active');
                          setPendingDeleteTeamId(t.id);
                        }}
                        {...btnProps('destructive', 'sm')}
                      >
                        Remove
                      </button>
                    ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className={`rounded-2xl p-3 flex items-center gap-2 ${groupCardBg}`}>
          <input
            type="text"
            aria-label="New team name"
            value={newTeamName}
            onChange={(e) => setNewTeamName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') createTeam();
            }}
            placeholder="New Team Name"
            className={`flex-1 min-w-0 px-3 py-2.5 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
          />
          <button
            type="button"
            onClick={createTeam}
            {...btnProps('primary', 'md', 'shrink-0')}
          >
            + Create
          </button>
        </div>
      </div>
    </div>
  );
}
