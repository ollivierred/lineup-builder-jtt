import type { User } from 'firebase/auth';
import { Suspense, useState } from 'react';
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type {
  AppAccessMode,
  AppState,
  AppTheme,
  ArchivedSeason,
  MatchplayPreset,
  SettingsTab,
  Team,
  TemplateKey,
  UiStyles
} from '../types';
import type { CoachInviteRecord } from '../utils/cloudSync';
import { createDefaultCourts, uid } from '../utils/storage';
import { getMergedArchivedSeasons, groupArchivedSeasonsByLabel } from '../utils/teamHelpers';
import { useDialogFocus } from '../utils/uiHelpers';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  GoogleG,
  HelpCircle,
  LayoutGrid,
  Lock,
  MessageSquare,
  Moon,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  TennisBall,
  Unlock,
  Users,
  X
} from './Icons';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { PWAInstallButton, PWAInstalledFooter } from './PWAControls';
const SettingsRosterSection = lazyWithRetry(() =>
  import('./settings/SettingsRosterSection').then((m) => ({ default: m.SettingsRosterSection }))
);
const SettingsBackupSection = lazyWithRetry(() =>
  import('./settings/SettingsBackupSection').then((m) => ({ default: m.SettingsBackupSection }))
);
const SettingsSyncSection = lazyWithRetry(() =>
  import('./settings/SettingsSyncSection').then((m) => ({ default: m.SettingsSyncSection }))
);
const SettingsTeamsSection = lazyWithRetry(() =>
  import('./settings/SettingsTeamsSection').then((m) => ({ default: m.SettingsTeamsSection }))
);
const SettingsArchivesSection = lazyWithRetry(() =>
  import('./settings/SettingsArchivesSection').then((m) => ({ default: m.SettingsArchivesSection }))
);
const SettingsTemplatesSection = lazyWithRetry(() =>
  import('./settings/SettingsTemplatesSection').then((m) => ({ default: m.SettingsTemplatesSection }))
);

interface SettingsModalProps {
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  activeTeam: Team;
  updateActiveTeam: (updater: (t: Team) => Team) => void;
  selectTeam: (teamId: string) => void;
  deleteTeam: (teamId: string) => void;
  settingsTab: SettingsTab;
  setSettingsTab: (tab: SettingsTab) => void;
  settingsTemplateTab: TemplateKey;
  setSettingsTemplateTab: (tab: TemplateKey) => void;
  newPlayerName: string;
  setNewPlayerName: (name: string) => void;
  newPlayerGender: string;
  setNewPlayerGender: (gender: string) => void;
  newTeamName: string;
  setNewTeamName: (name: string) => void;
  cloudUser: User | null;
  isAuthReady: boolean;
  isCloudBusy: boolean;
  isWorkspaceOwner: boolean;
  canManageAdmin: boolean;
  isAppOwner: boolean;
  accessMode: AppAccessMode;
  isUpdatingAccessMode: boolean;
  canUseOwnWorkspace: boolean;
  effectiveWorkspaceOwnerId: string | null;
  activeSharedOwnerName: string;
  outgoingInvites: CoachInviteRecord[];
  incomingInvites: CoachInviteRecord[];
  newCoachName: string;
  setNewCoachName: (name: string) => void;
  newCoachPhone: string;
  setNewCoachPhone: (phone: string) => void;
  invitePhonesMap: Record<string, string>;
  onCloudSignIn: () => void;
  onCloudSignOut: () => void;
  onPushLocalToCloud: () => void;
  onSetAppAccessMode: (mode: AppAccessMode) => void;
  onSwitchWorkspace: (ownerId: string) => void;
  onCreateTextCoCoachInvite: () => void;
  onTextCoCoachInvite: (invite: CoachInviteRecord) => void;
  onApproveCoCoachRequest: (invite: CoachInviteRecord) => void;
  onDeclineCoCoachRequest: (invite: CoachInviteRecord) => void;
  onResendCoCoachInvite: (invite: CoachInviteRecord) => void;
  onShareCoCoachInvite: (invite: CoachInviteRecord) => void;
  onAcceptCoachInvite: (invite: CoachInviteRecord) => void;
  onDeclineCoachInvite: (invite: CoachInviteRecord) => void;
  onRemoveCoCoach: (invite: CoachInviteRecord) => void;
  onLeaveSharedWorkspace: (invite: CoachInviteRecord) => void;
  pendingDeletePlayerId: string | null;
  setPendingDeletePlayerId: (id: string | null) => void;
  pendingDeleteTeamId: string | null;
  setPendingDeleteTeamId: (id: string | null) => void;
  settingsFileError: string;
  setSettingsFileError: (err: string) => void;
  isMatchDayMode: boolean;
  setIsMatchDayMode: React.Dispatch<React.SetStateAction<boolean>>;
  handleCsvRosterUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  onImportRosterCsvText: (csvText: string) => boolean;
  resetTemplateToDefault: (key: TemplateKey) => void;
  downloadBackupJson: () => void;
  handleJsonBackupUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  openResetConfirmModal: () => void;
  openArchiveSeasonModal: () => void;
  onCopyRecap: (text: string, label?: string) => void;
  onCreateArchivedSeason: (teamName: string, label: string) => ArchivedSeason | null;
  onUpdateArchivedSeason: (updated: ArchivedSeason) => void;
  onDeleteArchivedSeason: (seasonId: string) => void;
  isPracticeMode: boolean;
  onTogglePracticeMode: (enable: boolean) => void;
  onSyncPracticePool: () => void;
  onUpdateMatchplayPreset: (patch: Partial<MatchplayPreset>) => void;
  onApplyMatchplayPresetToSession: (presetOverride?: MatchplayPreset) => void;
  updateAvailable: boolean;
  isCheckingUpdate: boolean;
  isUpdatingApp: boolean;
  lastUpdateCheckAt: number | null;
  onCheckForUpdates: () => void;
  onApplyUpdate: () => void;
  onOpenJttGuide: () => void;
  showToast: (msg: string) => void;
  onClose: () => void;
  isDarkMode: boolean;
  setIsDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  theme: AppTheme;
  ui: UiStyles;
}

const SECTION_TITLES: Record<SettingsTab, string> = {
  hub: 'Settings',
  roster: 'Roster & Contacts',
  templates: 'Templates & Presets',
  teams: 'Teams',
  archives: 'Past Seasons',
  sync: 'Co-Coaches & Workspaces',
  backup: 'Backups & Restore',
  advanced: 'Club Admin & Advanced'
};

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'C').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function SettingsModal({
  appState,
  setAppState,
  activeTeam,
  updateActiveTeam,
  selectTeam,
  deleteTeam,
  settingsTab,
  setSettingsTab,
  settingsTemplateTab,
  setSettingsTemplateTab,
  newPlayerName,
  setNewPlayerName,
  newPlayerGender,
  setNewPlayerGender,
  newTeamName,
  setNewTeamName,
  cloudUser,
  isAuthReady,
  isCloudBusy,
  isWorkspaceOwner,
  canManageAdmin,
  isAppOwner,
  accessMode,
  isUpdatingAccessMode,
  canUseOwnWorkspace,
  effectiveWorkspaceOwnerId,
  activeSharedOwnerName,
  outgoingInvites,
  incomingInvites,
  newCoachName,
  setNewCoachName,
  newCoachPhone,
  setNewCoachPhone,
  invitePhonesMap,
  onCloudSignIn,
  onCloudSignOut,
  onPushLocalToCloud,
  onSetAppAccessMode,
  onSwitchWorkspace,
  onCreateTextCoCoachInvite,
  onTextCoCoachInvite,
  onApproveCoCoachRequest,
  onDeclineCoCoachRequest,
  onResendCoCoachInvite,
  onShareCoCoachInvite,
  onAcceptCoachInvite,
  onDeclineCoachInvite,
  onRemoveCoCoach,
  onLeaveSharedWorkspace,
  pendingDeletePlayerId,
  setPendingDeletePlayerId,
  pendingDeleteTeamId: _pendingDeleteTeamId,
  setPendingDeleteTeamId,
  settingsFileError,
  setSettingsFileError,
  isMatchDayMode,
  setIsMatchDayMode,
  handleCsvRosterUpload,
  onImportRosterCsvText,
  resetTemplateToDefault,
  downloadBackupJson,
  handleJsonBackupUpload,
  openResetConfirmModal,
  openArchiveSeasonModal,
  onCopyRecap,
  onCreateArchivedSeason,
  onUpdateArchivedSeason,
  onDeleteArchivedSeason,
  isPracticeMode,
  onTogglePracticeMode,
  onSyncPracticePool,
  onUpdateMatchplayPreset,
  onApplyMatchplayPresetToSession,
  updateAvailable,
  isCheckingUpdate,
  isUpdatingApp,
  lastUpdateCheckAt,
  onCheckForUpdates,
  onApplyUpdate,
  onOpenJttGuide,
  showToast,
  onClose,
  isDarkMode,
  setIsDarkMode,
  theme,
  ui
}: SettingsModalProps) {
  const { cardSurface, subtleText, dividerClass, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [returnToAdvanced, setReturnToAdvanced] = useState(false);

  // Harmonized with the rest of the app's exact canvas, cardSurface, and border tokens
  const sheetBg = isDarkMode
    ? 'bg-slate-950 text-slate-100 border-slate-800'
    : 'text-slate-900 border-slate-200/80';
  const groupCardBg = `border shadow-sm ${cardSurface}`;
  const groupDivide = dividerClass;
  const rowInteractive = isDarkMode
    ? 'hover:bg-slate-800/60 active:bg-slate-800'
    : 'hover:bg-slate-50 active:bg-slate-100/80';
  const rowIconTone = isDarkMode ? 'text-slate-300' : 'text-slate-600';
  const rowMetaTone = subtleText;

  const isOwnerLockedTab = (tab: SettingsTab): boolean =>
    !canManageAdmin && (tab === 'roster' || tab === 'templates' || tab === 'teams' || tab === 'backup');

  const navigateSection = (tab: SettingsTab, fromAdvanced = false) => {
    if (isOwnerLockedTab(tab)) {
      showToast('Head Coach only');
      return;
    }
    setReturnToAdvanced(fromAdvanced);
    setSettingsTab(tab);
    setPendingDeletePlayerId(null);
    setPendingDeleteTeamId(null);
  };

  const handleFileLabelKeyDown = (e: ReactKeyboardEvent<HTMLLabelElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.currentTarget.querySelector<HTMLInputElement>('input[type="file"]')?.click();
    }
  };

  const createTeam = () => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const clean = newTeamName.trim();
    if (!clean) return showToast('Enter a team name');
    const created: Team = {
      id: uid('team'),
      name: clean,
      matchInfo: {
        date: '',
        opponent: '',
        location: '',
        homeAway: 'Home',
        checkInTime: '',
        doublesTime: '',
        singlesTime: '',
        locked: false
      },
      players: [],
      courts: createDefaultCourts(),
      history: []
    };
    setAppState((prev) => ({
      ...prev,
      teams: [...prev.teams, created],
      activeTeamId: created.id
    }));
    setNewTeamName('');
    showToast(`Created ${clean}`);
  };

  // Hub summary metadata
  const allArchivedSeasons = getMergedArchivedSeasons(appState.archivedSeasons, appState.teams);
  const archivedSeasonGroups = groupArchivedSeasonsByLabel(allArchivedSeasons);
  const activeIncomingInvites = incomingInvites.filter((inv) => inv.status !== 'declined');
  const pendingIncomingCount = activeIncomingInvites.filter((inv) => inv.status === 'pending').length;
  const requestedIncomingCount = activeIncomingInvites.filter((inv) => inv.status === 'requested').length;
  const requestedOutgoingCount = outgoingInvites.filter((inv) => inv.status === 'requested').length;
  const confirmedOutgoingCount = outgoingInvites.filter((inv) => inv.status === 'accepted').length;
  const pendingOutgoingCount = outgoingInvites.filter((inv) => inv.status === 'pending').length;

  const accountSubtitle = !cloudUser
    ? 'Sync teams & co-coaches across devices'
    : requestedOutgoingCount > 0
      ? `${requestedOutgoingCount} co-coach approval${requestedOutgoingCount === 1 ? '' : 's'} needed`
      : pendingIncomingCount > 0
        ? `${pendingIncomingCount} pending co-coach invite${pendingIncomingCount === 1 ? '' : 's'}`
        : requestedIncomingCount > 0
          ? 'Waiting for head coach approval'
          : !isWorkspaceOwner
            ? `Shared · ${activeSharedOwnerName || 'Co-Coach'}`
            : confirmedOutgoingCount > 0 || pendingOutgoingCount > 0
              ? `My Teams · ${[
                  confirmedOutgoingCount > 0 ? `${confirmedOutgoingCount} confirmed` : '',
                  pendingOutgoingCount > 0 ? `${pendingOutgoingCount} pending` : ''
                ]
                  .filter(Boolean)
                  .join(', ')}`
              : 'My Teams · Co-Coaches & Sync';

  const isHub = settingsTab === 'hub';
  const isAdvanced = settingsTab === 'advanced';

  const sortedOutgoingInvites = [...outgoingInvites].sort((a, b) => {
    const rank: Record<CoachInviteRecord['status'], number> = {
      requested: 0,
      accepted: 1,
      pending: 2,
      declined: 3
    };
    return rank[a.status] - rank[b.status];
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 sm:p-4 phone-landscape:p-2"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div aria-hidden="true" className="fixed inset-0 hidden sm:block" onClick={onClose} />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`relative z-10 w-full h-[100dvh] sm:h-[min(660px,calc(100dvh-1.5rem))] phone-landscape:h-[calc(100dvh-1rem)] sm:max-w-lg phone-landscape:max-w-xl sm:rounded-3xl phone-landscape:rounded-2xl shadow-2xl border flex flex-col overflow-hidden outline-none ${sheetBg}`}
        style={isDarkMode ? undefined : { backgroundColor: theme.bg }}
      >
        {/* TOP HEADER */}
        <div
          className={`px-4 py-3 flex items-center justify-between gap-2 shrink-0 border-b ${
            isDarkMode ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200/80 bg-white/85'
          }`}
        >
          {isHub ? (
            <h2 id="settings-modal-title" className="text-base font-extrabold tracking-tight">
              Settings
            </h2>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() =>
                  navigateSection(
                    returnToAdvanced && (settingsTab === 'templates' || settingsTab === 'backup')
                      ? 'advanced'
                      : 'hub'
                  )
                }
                aria-label={
                  returnToAdvanced && (settingsTab === 'templates' || settingsTab === 'backup')
                    ? 'Back to Club Admin & Advanced'
                    : 'Back to Settings'
                }
                {...btnProps('secondary', 'icon')}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h2 id="settings-modal-title" className="text-base font-extrabold tracking-tight truncate">
                {SECTION_TITLES[settingsTab]}
              </h2>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            {...btnProps('secondary', 'icon')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* CONTENT BODY */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* 0. SETTINGS HUB */}
          {isHub && (
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 pt-3.5 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] space-y-4">
              {/* Block 1: Account / Cloud Sync Profile Card -> Opens Co-Coaches & Workspaces */}
              <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
                <button
                  type="button"
                  onClick={() => navigateSection('sync')}
                  className={`w-full px-4 py-4 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  {/* Circular Avatar */}
                  {cloudUser?.photoURL && !avatarFailed ? (
                    <img
                      src={cloudUser.photoURL}
                      alt={cloudUser.displayName || 'Coach profile'}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="w-12 h-12 rounded-full object-cover shrink-0 ring-2"
                      style={{ ['--tw-ring-color' as string]: isDarkMode ? theme.accent400 : theme.dark900 }}
                    />
                  ) : (
                    <div
                      className="w-12 h-12 rounded-full shrink-0 flex items-center justify-center font-extrabold text-base ring-2"
                      style={{
                        backgroundColor: theme.dark900,
                        color: theme.accent400,
                        ['--tw-ring-color' as string]: isDarkMode ? theme.accent400 : theme.dark900
                      }}
                    >
                      {cloudUser ? getInitials(cloudUser.displayName, cloudUser.email) : <Cloud className="w-5 h-5" />}
                    </div>
                  )}

                  {/* Name, Email & Workspace Summary */}
                  <div className="min-w-0 flex-1">
                    <div className="text-[17px] font-extrabold leading-tight truncate">
                      {cloudUser ? cloudUser.displayName || 'Google Account' : 'Cloud Sync'}
                    </div>
                    {cloudUser && cloudUser.email && (
                      <div className={`text-xs mt-0.5 truncate ${rowMetaTone}`}>{cloudUser.email}</div>
                    )}
                    <div
                      className="mt-0.5 text-xs font-semibold truncate"
                      style={cloudUser ? { color: isDarkMode ? theme.accent400 : '#047857' } : undefined}
                    >
                      {cloudUser ? accountSubtitle : <span className={rowMetaTone}>{accountSubtitle}</span>}
                    </div>
                  </div>

                  {/* Direct Navigation Chevron */}
                  <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                </button>
              </div>

              {/* Block 2: Full-width Google Sign-In Pill (only when signed out) */}
              {!cloudUser && (
                <button
                  type="button"
                  disabled={!isAuthReady || isCloudBusy}
                  onClick={onCloudSignIn}
                  className={`w-full min-h-[52px] px-5 py-3.5 rounded-full flex items-center justify-center gap-3 transition disabled:opacity-50 ${groupCardBg} ${rowInteractive}`}
                >
                  <GoogleG className="w-5 h-5 shrink-0" />
                  <span className="text-[15px] font-semibold truncate">
                    {isCloudBusy ? 'Signing in...' : 'Sign in with Google'}
                  </span>
                </button>
              )}

              {/* Section 1: Everyday Coaching */}
              <div className="space-y-1.5">
                <h3 className={`px-1.5 text-xs font-bold tracking-tight ${rowMetaTone}`}>
                  {isPracticeMode ? 'Matchplay Controls' : 'Everyday Coaching'}
                </h3>
                <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                  {canManageAdmin && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isPracticeMode}
                      aria-label="Toggle Matchplay Mode"
                      onClick={() => onTogglePracticeMode(!isPracticeMode)}
                      className={`w-full min-h-[56px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                    >
                      <Sparkles
                        className={`w-5 h-5 shrink-0 ${
                          isPracticeMode
                            ? isDarkMode
                              ? 'text-teal-300'
                              : 'text-teal-600'
                            : rowIconTone
                        }`}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-[15px] font-semibold truncate">Matchplay Mode</div>
                        <div className={`text-xs truncate ${rowMetaTone}`}>
                          {isPracticeMode
                            ? 'On · Shared club roster active (JTT teams preserved)'
                            : 'Switch to open matchplay with saved presets'}
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                          isPracticeMode
                            ? isDarkMode
                              ? 'bg-teal-400'
                              : 'bg-teal-600'
                            : isDarkMode
                              ? 'bg-slate-700'
                              : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full shadow-sm transition-transform ${
                            isPracticeMode
                              ? isDarkMode
                                ? 'translate-x-5 bg-slate-950'
                                : 'translate-x-5 bg-white'
                              : 'translate-x-0 bg-white'
                          }`}
                        />
                      </span>
                    </button>
                  )}

                  {canManageAdmin && (isPracticeMode || appState.teams.length > 0) && (
                    <button
                      type="button"
                      onClick={() => navigateSection('roster')}
                      className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                    >
                      <Users className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                      <div className="flex-1 min-w-0">
                        <div className="text-[15px] font-semibold truncate">
                          {isPracticeMode ? 'Matchplay Roster & Contacts' : 'Roster & Contacts'}
                        </div>
                        {isPracticeMode && (
                          <div className={`text-xs truncate tabular-nums ${rowMetaTone}`}>
                            {activeTeam.players.length} club players
                          </div>
                        )}
                      </div>
                      <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    </button>
                  )}

                  {canManageAdmin && !isPracticeMode && (
                    <button
                      type="button"
                      onClick={() => navigateSection('teams')}
                      className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                    >
                      <LayoutGrid className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                      <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Teams</span>
                      <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    </button>
                  )}

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isDarkMode}
                    aria-label="Toggle Dark Mode"
                    onClick={() => setIsDarkMode((d) => !d)}
                    className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                  >
                    {isDarkMode ? (
                      <Moon className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                    ) : (
                      <Sun className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-[15px] font-semibold truncate">Dark Mode</div>
                      <div className={`text-xs truncate ${rowMetaTone}`}>
                        {isDarkMode ? 'Dark appearance' : 'Light appearance'}
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                        isDarkMode ? '' : 'bg-slate-300'
                      }`}
                      style={isDarkMode ? { backgroundColor: theme.accent400 } : undefined}
                    >
                      <span
                        className={`w-5 h-5 rounded-full shadow-sm transition-transform ${
                          isDarkMode ? 'translate-x-5 bg-slate-950' : 'translate-x-0 bg-white'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>

              {/* Section 2: Season & Reset (Head Coach only) */}
              {canManageAdmin && (isPracticeMode || appState.teams.length > 0) && (
                <div className="space-y-1.5">
                  <h3 className={`px-1.5 text-xs font-bold tracking-tight ${rowMetaTone}`}>
                    {isPracticeMode ? 'Session Reset' : 'Season & Reset'}
                  </h3>
                  <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        openResetConfirmModal();
                      }}
                      className={`w-full min-h-[56px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                    >
                      <RotateCcw className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                      <div className="flex-1 min-w-0">
                        <div className="text-[15px] font-semibold truncate">
                          {isPracticeMode ? 'Reset Matchplay' : 'Reset Week'}
                        </div>
                        <div className={`text-xs truncate ${rowMetaTone}`}>
                          {isPracticeMode
                            ? 'Clear courts & roll call, keep saved preset'
                            : 'Log results, reset courts & load next match'}
                        </div>
                      </div>
                      <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    </button>

                    {!isPracticeMode && appState.teams.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          openArchiveSeasonModal();
                        }}
                        className={`w-full min-h-[56px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                      >
                        <Archive className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                        <div className="flex-1 min-w-0">
                          <div className="text-[15px] font-semibold truncate">End &amp; Archive Season</div>
                          <div className={`text-xs truncate ${rowMetaTone}`}>
                            Save season stats &amp; remove finished teams
                          </div>
                        </div>
                        <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Past Seasons Archive Access (always accessible, including in Practice Mode or with 0 active teams) */}
              {allArchivedSeasons.length > 0 && (
                <div className="pt-0.5">
                  <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
                    <button
                      type="button"
                      onClick={() => navigateSection('archives')}
                      className={`w-full min-h-[56px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                    >
                      <Archive className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                      <div className="flex-1 min-w-0">
                        <div className="text-[15px] font-semibold truncate">
                          Past Seasons ({archivedSeasonGroups.length})
                        </div>
                        <div className={`text-xs truncate ${rowMetaTone}`}>
                          {allArchivedSeasons.length}{' '}
                          {allArchivedSeasons.length === 1 ? 'archived team' : 'archived teams'} ·
                          Records, matches &amp; player stats
                        </div>
                      </div>
                      <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    </button>
                  </div>
                </div>
              )}

              {/* Section 3: Club Admin & Advanced */}
              <div className="pt-0.5">
                <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
                  <button
                    type="button"
                    onClick={() => navigateSection('advanced')}
                    className={`w-full min-h-[56px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                  >
                    <Settings className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[15px] font-semibold truncate">
                          Club Admin &amp; Advanced
                        </span>
                        {updateAvailable && (
                          <span
                            aria-label="Update ready"
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }}
                          />
                        )}
                      </div>
                      <div className={`text-xs truncate ${rowMetaTone}`}>
                        {updateAvailable
                          ? 'Update ready · Templates, previews, backups & help'
                          : 'Templates, previews, backups, help & updates'}
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                  </button>
                </div>
              </div>

              {/* Quiet installed status footer (only when installed on home screen) */}
              <PWAInstalledFooter isDarkMode={isDarkMode} />
            </div>
          )}

          {/* CLUB ADMIN & ADVANCED SUB-VIEW */}
          {isAdvanced && (
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 pt-3.5 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] space-y-4">
              {(canManageAdmin || isWorkspaceOwner) && (
                <div className="space-y-1.5">
                  <h3 className={`px-1.5 text-xs font-bold tracking-tight ${rowMetaTone}`}>
                    Coaching Setup &amp; Access
                  </h3>
                  <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                    {canManageAdmin && (
                      <button
                        type="button"
                        onClick={() => navigateSection('templates', true)}
                        className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                      >
                        <MessageSquare className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                        <div className="flex-1 min-w-0">
                          <div className="text-[15px] font-semibold truncate">Templates &amp; Presets</div>
                          <div className={`text-xs truncate ${rowMetaTone}`}>
                            JTT message templates &amp; saved Matchplay defaults
                          </div>
                        </div>
                        <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                      </button>
                    )}

                    {isWorkspaceOwner && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isMatchDayMode}
                        aria-label="Toggle Match-Day Preview Mode"
                        onClick={() => setIsMatchDayMode((v) => !v)}
                        className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                      >
                        <TennisBall className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                        <div className="flex-1 min-w-0">
                          <div className="text-[15px] font-semibold truncate">Match-Day Preview Mode</div>
                          <div className={`text-xs truncate ${rowMetaTone}`}>
                            Device preview · test the co-coach view safely
                          </div>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                            isMatchDayMode
                              ? ''
                              : isDarkMode
                                ? 'bg-slate-700'
                                : 'bg-slate-300'
                          }`}
                          style={
                            isMatchDayMode
                              ? { backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }
                              : undefined
                          }
                        >
                          <span
                            className={`w-5 h-5 rounded-full shadow-sm transition-transform ${
                              isMatchDayMode
                                ? isDarkMode
                                  ? 'translate-x-5 bg-slate-950'
                                  : 'translate-x-5 bg-white'
                                : 'translate-x-0 bg-white'
                            }`}
                          />
                        </span>
                      </button>
                    )}

                    {isAppOwner && canManageAdmin && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={accessMode === 'private'}
                        aria-label="Toggle Private Club Mode"
                        disabled={isUpdatingAccessMode}
                        onClick={() => onSetAppAccessMode(accessMode === 'private' ? 'open' : 'private')}
                        className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition disabled:opacity-60 ${rowInteractive}`}
                      >
                        {accessMode === 'private' ? (
                          <Lock className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                        ) : (
                          <Unlock className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="text-[15px] font-semibold truncate">Private Club Mode</div>
                          <div className={`text-xs truncate ${rowMetaTone}`}>
                            {isUpdatingAccessMode
                              ? 'Updating access...'
                              : accessMode === 'private'
                                ? 'Club access · require invite approval to join'
                                : 'Off · Open Coach Mode active'}
                          </div>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                            accessMode === 'private'
                              ? ''
                              : isDarkMode
                                ? 'bg-slate-700'
                                : 'bg-slate-300'
                          }`}
                          style={
                            accessMode === 'private'
                              ? { backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }
                              : undefined
                          }
                        >
                          <span
                            className={`w-5 h-5 rounded-full shadow-sm transition-transform ${
                              accessMode === 'private'
                                ? isDarkMode
                                  ? 'translate-x-5 bg-slate-950'
                                  : 'translate-x-5 bg-white'
                                : 'translate-x-0 bg-white'
                            }`}
                          />
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <h3 className={`px-1.5 text-xs font-bold tracking-tight ${rowMetaTone}`}>
                  {canManageAdmin ? 'App & Data' : 'App'}
                </h3>
                <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                  {canManageAdmin && (
                    <button
                      type="button"
                      onClick={() => navigateSection('backup', true)}
                      className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                    >
                      <Download className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                      <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">
                        Backups &amp; Restore
                      </span>
                      <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenJttGuide();
                    }}
                    className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                  >
                    <HelpCircle className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                    <div className="flex-1 min-w-0">
                      <div className="text-[15px] font-semibold truncate">Help &amp; JTT Guide</div>
                      <div className={`text-xs truncate ${rowMetaTone}`}>
                        Guidelines, weekly checklist &amp; terms
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                  </button>

                  <button
                    type="button"
                    disabled={isCheckingUpdate || isUpdatingApp}
                    onClick={updateAvailable ? onApplyUpdate : onCheckForUpdates}
                    className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition disabled:opacity-70 ${rowInteractive}`}
                  >
                    <RefreshCw
                      className={`w-5 h-5 shrink-0 ${
                        isCheckingUpdate || isUpdatingApp ? 'animate-spin' : ''
                      } ${updateAvailable ? '' : rowIconTone}`}
                      style={
                        updateAvailable
                          ? { color: isDarkMode ? theme.accent400 : theme.dark900 }
                          : undefined
                      }
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[15px] font-semibold truncate">
                          {updateAvailable ? 'Update Ready' : 'App Updates'}
                        </span>
                        {updateAvailable && (
                          <span
                            aria-hidden="true"
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }}
                          />
                        )}
                      </div>
                      <div className={`text-xs truncate ${rowMetaTone}`}>
                        {isUpdatingApp
                          ? 'Installing latest version...'
                          : updateAvailable
                            ? 'Tap to load the newest version'
                            : isCheckingUpdate
                              ? 'Checking for updates...'
                              : lastUpdateCheckAt
                                ? `Up to date · Checked ${new Date(lastUpdateCheckAt).toLocaleTimeString([], {
                                    hour: 'numeric',
                                    minute: '2-digit'
                                  })}`
                                : 'Check for the latest version'}
                      </div>
                    </div>
                    {updateAvailable ? (
                      <span
                        className="px-3 py-1 rounded-full text-xs font-extrabold shrink-0"
                        style={{
                          backgroundColor: theme.accent400,
                          color: theme.accentText
                        }}
                      >
                        {isUpdatingApp ? 'Updating...' : 'Update'}
                      </span>
                    ) : (
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 ${
                          isDarkMode
                            ? 'bg-slate-800 text-slate-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {isCheckingUpdate ? 'Checking' : 'Check'}
                      </span>
                    )}
                  </button>

                  <PWAInstallButton
                    theme={theme}
                    isDarkMode={isDarkMode}
                    hideWhenInstalled
                    onInstalled={() => showToast('App installed!')}
                  />
                </div>
              </div>
            </div>
          )}

          {/* DETAIL VIEWS (Lazy-loaded per Settings section) */}
          {!isHub && !isAdvanced && (
            <Suspense
              fallback={
                <div className={`flex-1 flex items-center justify-center p-8 text-xs font-semibold ${rowMetaTone}`}>
                  Loading {SECTION_TITLES[settingsTab]}…
                </div>
              }
            >
              {settingsTab === 'roster' && (
                <SettingsRosterSection
                  appState={appState}
                  activeTeam={activeTeam}
                  updateActiveTeam={updateActiveTeam}
                  selectTeam={selectTeam}
                  canManageAdmin={canManageAdmin}
                  isPracticeMode={isPracticeMode}
                  onSyncPracticePool={onSyncPracticePool}
                  newPlayerName={newPlayerName}
                  setNewPlayerName={setNewPlayerName}
                  newPlayerGender={newPlayerGender}
                  setNewPlayerGender={setNewPlayerGender}
                  pendingDeletePlayerId={pendingDeletePlayerId}
                  setPendingDeletePlayerId={setPendingDeletePlayerId}
                  handleCsvRosterUpload={handleCsvRosterUpload}
                  onImportRosterCsvText={onImportRosterCsvText}
                  handleFileLabelKeyDown={handleFileLabelKeyDown}
                  showToast={showToast}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  ui={ui}
                  groupCardBg={groupCardBg}
                  groupDivide={groupDivide}
                  rowMetaTone={rowMetaTone}
                />
              )}

              {settingsTab === 'templates' && (
                <SettingsTemplatesSection
                  appState={appState}
                  setAppState={setAppState}
                  settingsTemplateTab={settingsTemplateTab}
                  setSettingsTemplateTab={setSettingsTemplateTab}
                  resetTemplateToDefault={resetTemplateToDefault}
                  isPracticeMode={isPracticeMode}
                  onUpdateMatchplayPreset={onUpdateMatchplayPreset}
                  onApplyMatchplayPresetToSession={onApplyMatchplayPresetToSession}
                  showToast={showToast}
                  isDarkMode={isDarkMode}
                  ui={ui}
                  groupCardBg={groupCardBg}
                  rowMetaTone={rowMetaTone}
                />
              )}

              {settingsTab === 'teams' && (
                <SettingsTeamsSection
                  appState={appState}
                  activeTeam={activeTeam}
                  updateActiveTeam={updateActiveTeam}
                  selectTeam={selectTeam}
                  newTeamName={newTeamName}
                  setNewTeamName={setNewTeamName}
                  createTeam={createTeam}
                  deleteTeam={deleteTeam}
                  isWorkspaceOwner={canManageAdmin}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  ui={ui}
                  groupCardBg={groupCardBg}
                  groupDivide={groupDivide}
                  rowMetaTone={rowMetaTone}
                />
              )}

              {settingsTab === 'archives' && (
                <SettingsArchivesSection
                  archivedSeasons={allArchivedSeasons}
                  isWorkspaceOwner={canManageAdmin}
                  onCopyRecap={onCopyRecap}
                  onCreateArchivedSeason={onCreateArchivedSeason}
                  onUpdateArchivedSeason={onUpdateArchivedSeason}
                  onDeleteArchivedSeason={onDeleteArchivedSeason}
                  showToast={showToast}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  ui={ui}
                  groupCardBg={groupCardBg}
                  groupDivide={groupDivide}
                  rowMetaTone={rowMetaTone}
                />
              )}

              {settingsTab === 'sync' && (
                <SettingsSyncSection
                  cloudUser={cloudUser}
                  isAuthReady={isAuthReady}
                  isCloudBusy={isCloudBusy}
                  isWorkspaceOwner={isWorkspaceOwner}
                  isAppOwner={isAppOwner}
                  accessMode={accessMode}
                  isUpdatingAccessMode={isUpdatingAccessMode}
                  canUseOwnWorkspace={canUseOwnWorkspace}
                  effectiveWorkspaceOwnerId={effectiveWorkspaceOwnerId}
                  activeSharedOwnerName={activeSharedOwnerName}
                  activeIncomingInvites={activeIncomingInvites}
                  sortedOutgoingInvites={sortedOutgoingInvites}
                  invitePhonesMap={invitePhonesMap}
                  newCoachName={newCoachName}
                  setNewCoachName={setNewCoachName}
                  newCoachPhone={newCoachPhone}
                  setNewCoachPhone={setNewCoachPhone}
                  onCloudSignIn={onCloudSignIn}
                  onCloudSignOut={onCloudSignOut}
                  onPushLocalToCloud={onPushLocalToCloud}
                  onSetAppAccessMode={onSetAppAccessMode}
                  onCreateTextCoCoachInvite={onCreateTextCoCoachInvite}
                  onTextCoCoachInvite={onTextCoCoachInvite}
                  onShareCoCoachInvite={onShareCoCoachInvite}
                  onApproveCoCoachRequest={onApproveCoCoachRequest}
                  onDeclineCoCoachRequest={onDeclineCoCoachRequest}
                  onResendCoCoachInvite={onResendCoCoachInvite}
                  onRemoveCoCoach={onRemoveCoCoach}
                  onAcceptCoachInvite={onAcceptCoachInvite}
                  onDeclineCoachInvite={onDeclineCoachInvite}
                  onLeaveSharedWorkspace={onLeaveSharedWorkspace}
                  onSwitchWorkspace={onSwitchWorkspace}
                  isDarkMode={isDarkMode}
                  theme={theme}
                  ui={ui}
                  groupCardBg={groupCardBg}
                  groupDivide={groupDivide}
                  rowMetaTone={rowMetaTone}
                />
              )}

              {settingsTab === 'backup' && (
                <SettingsBackupSection
                  downloadBackupJson={downloadBackupJson}
                  handleJsonBackupUpload={handleJsonBackupUpload}
                  handleFileLabelKeyDown={handleFileLabelKeyDown}
                  settingsFileError={settingsFileError}
                  setSettingsFileError={setSettingsFileError}
                  ui={ui}
                  groupCardBg={groupCardBg}
                  rowMetaTone={rowMetaTone}
                />
              )}

            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
}
