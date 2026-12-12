import type { SettingsTab } from '../types';

export const OWNER_ONLY_SETTINGS_TABS: readonly SettingsTab[] = [
  'roster',
  'templates',
  'teams',
  'backup'
];

export const MATCH_DAY_CLOUD_TEAM_KEYS = [
  'matchInfo',
  'players',
  'courts',
  'history',
  'updatedByUid',
  'updatedAt'
] as const;

export const OWNER_CLOUD_TEAM_KEYS = [
  'name',
  'order',
  'matchInfo',
  'players',
  'courts',
  'history',
  'deletedHistory',
  'schedule',
  'rsvpPollId',
  'editorEmails',
  'updatedByUid',
  'updatedAt'
] as const;

export function isOwnerOnlySettingsTab(tab: SettingsTab): boolean {
  return OWNER_ONLY_SETTINGS_TABS.includes(tab);
}

export function canAccessSettingsTab(tab: SettingsTab, isWorkspaceOwner: boolean): boolean {
  if (isWorkspaceOwner) return true;
  return !isOwnerOnlySettingsTab(tab);
}

export function isMatchDetailsLocked(options: {
  isWorkspaceOwner: boolean;
  isViewOnlyMode: boolean;
  detailsLocked?: boolean;
}): boolean {
  return options.isViewOnlyMode || !options.isWorkspaceOwner || Boolean(options.detailsLocked);
}

export function canEditMatchDetails(options: {
  isWorkspaceOwner: boolean;
  isViewOnlyMode: boolean;
  detailsLocked?: boolean;
}): boolean {
  return !isMatchDetailsLocked(options);
}

export function canManageSeasonAdmin(isWorkspaceOwner: boolean, isViewOnlyMode: boolean): boolean {
  return isWorkspaceOwner && !isViewOnlyMode;
}

export function canPerformMatchDayAction(isViewOnlyMode: boolean): boolean {
  return !isViewOnlyMode;
}

export function getAllowedCloudTeamUpdateKeys(isWorkspaceOwner: boolean): readonly string[] {
  return isWorkspaceOwner ? OWNER_CLOUD_TEAM_KEYS : MATCH_DAY_CLOUD_TEAM_KEYS;
}
