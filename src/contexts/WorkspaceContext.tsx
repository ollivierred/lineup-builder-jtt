import React, { createContext, useContext } from 'react';
import type { SettingsTab, StepId, Team } from '../types';

export interface WorkspaceContextValue {
  teams: Team[];
  activeTeam: Team;
  isPracticeMode: boolean;
  isWorkspaceOwner: boolean;
  canManageAdmin: boolean;
  selectTeam: (teamId: string) => void;
  togglePracticeMode: (enable: boolean) => void;
  navigateStep: (step: StepId) => void;
  openSettingsModal: (tab?: SettingsTab) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({
  value,
  children
}: {
  value: WorkspaceContextValue;
  children: React.ReactNode;
}) {
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return ctx;
}
